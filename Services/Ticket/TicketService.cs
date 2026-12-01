using BugFix.Api.Data;
using BugFix.Api.Models;
using BugFix.Api.Views.Projects.Dtos;
using BugFix.Api.Views.Tickets;
using BugFix.Api.Views.Tickets.Dtos;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace BugFix.Api.Services.Tickets;

public sealed class TicketService : ITicketService
{
    private readonly ContextDB _db;

    public TicketService(ContextDB db)
    {
        _db = db;
    }

    public async Task<TicketOperationResult<TicketDto>> CreateAsync(Guid projectId, Guid userId, CreateTicketRequest request)
    {
        var user = await _db.Users
            .AsNoTracking()
            .SingleOrDefaultAsync(user => user.Id == userId);

        if (user is null)
        {
            return new(TicketOperationStatus.Unauthorized);
        }

        var projectExists = await _db.Projects
            .AnyAsync(project => project.Id == projectId);

        if (!projectExists)
        {
            return new(TicketOperationStatus.ProjectNotFound);
        }

        if (user.IsTeacher)
        {
            return new(TicketOperationStatus.Forbidden);
        }

        var author = await _db.ProjectMembers
            .OfType<Tester>()
            .AsNoTracking()
            .SingleOrDefaultAsync(member => member.ProjectId == projectId && member.UserId == userId);

        if (author is null)
        {
            return new(TicketOperationStatus.Forbidden);
        }

        if (!TimeZoneInfo.TryFindSystemTimeZoneById(user.TimeZoneId, out var timeZone))
        {
            return new(
                TicketOperationStatus.Conflict,
                Message: "В аккаунте указан недоступный часовой пояс."
            );
        }

        var nowUtc = DateTime.UtcNow;

        var localNow = TimeZoneInfo.ConvertTimeFromUtc(nowUtc, timeZone);

        var today = DateOnly.FromDateTime(localNow);
        var deadline = request.Deadline!.Value;

        if (deadline < today)
        {
            return new(
                TicketOperationStatus.InvalidRequest,
                Message: "Дедлайн не может быть раньше сегодняшней даты.",
                Field: "deadline"
            );
        }

        var ticket = new Ticket
        {
            ProjectId = projectId,
            AuthorId = author.Id,
            Name = request.Name.Trim(),
            Description = request.Description.Trim(),
            StepsToReproduce = request.StepsToReproduce.Trim(),
            Priority = request.Priority!.Value,
            Deadline = deadline,
            Status = TicketStatus.New,
            CreatedAtUtc = nowUtc
        };

        ticket.History.Add(new TicketHistoryEntry
        {
            TicketId = ticket.Id,
            ActorUserId = user.Id,
            Action = "Created",
            Details = "Тикет создан.",
            CreatedAtUtc = nowUtc
        });

        _db.Tickets.Add(ticket);

        try
        {
            await _db.SaveChangesAsync();
        }
        catch (DbUpdateException exception) when (
            exception.InnerException is PostgresException
            {
                SqlState: PostgresErrorCodes.ForeignKeyViolation
            })
        {
            return new(
                TicketOperationStatus.Conflict,
                Message: "ПО или состав команды изменились. Обновите данные."
            );
        }

        var response = new TicketDto(
            ticket.Id,
            ticket.ProjectId,
            ticket.Name,
            ticket.Description,
            ticket.StepsToReproduce,
            ticket.Priority,
            ticket.Deadline,
            ticket.Status.ToString(),
            ticket.CreatedAtUtc,
            new ProjectMemberDto(
                author.Id,
                user.Id,
                user.UserName!,
                "Tester"
            )
        );

        return new(TicketOperationStatus.Success, response);
    }

    private async Task<TicketOperationResult<TimeZoneInfo>> CheckReadAccessAsync(Guid projectId, Guid userId)
    {
        var user = await _db.Users
            .AsNoTracking()
            .Where(user => user.Id == userId)
            .Select(user => new { user.TimeZoneId })
            .SingleOrDefaultAsync();

        if (user is null)
        {
            return new(TicketOperationStatus.Unauthorized);
        }

        var projectAvailable = await _db.Projects
            .AnyAsync(project => project.Id == projectId && project.Members.Any(member => member.UserId == userId));

        if (!projectAvailable)
        {
            return new(TicketOperationStatus.ProjectNotFound);
        }

        if (!TimeZoneInfo.TryFindSystemTimeZoneById(user.TimeZoneId, out var timeZone))
        {
            return new(
                TicketOperationStatus.Conflict,
                Message: "В аккаунте указан недоступный часовой пояс."
            );
        }

        return new(TicketOperationStatus.Success, timeZone);
    }

    public async Task<TicketOperationResult<IReadOnlyList<TicketListItemDto>>> GetAllAsync(Guid projectId, Guid userId)
    {
        var access = await CheckReadAccessAsync(projectId, userId);

        if (access.Status != TicketOperationStatus.Success)
        {
            return new(
                access.Status,
                Message: access.Message
            );
        }

        var localNow = TimeZoneInfo.ConvertTimeFromUtc(
            DateTime.UtcNow,
            access.Value!);

        var today = DateOnly.FromDateTime(localNow);

        var tickets = await _db.Tickets
            .AsNoTracking()
            .Where(ticket =>
                ticket.ProjectId == projectId &&
                ticket.Project.Members.Any(member => member.UserId == userId)
            )
            .OrderByDescending(ticket => ticket.CreatedAtUtc)
            .ThenByDescending(ticket => ticket.Id)
            .Select(ticket => new TicketListItemDto(
                ticket.Id,
                ticket.Name,
                ticket.Priority,
                ticket.Deadline,
                ticket.Status.ToString(),
                ticket.CreatedAtUtc,
                ticket.Status != TicketStatus.Closed && ticket.Deadline < today,
                new ProjectMemberDto(
                    ticket.Author.Id,
                    ticket.Author.UserId,
                    ticket.Author.User.UserName!,
                    "Tester"
                )
            ))
            .ToListAsync();

        return new(TicketOperationStatus.Success, tickets);
    }

    public async Task<TicketOperationResult<TicketDetailsDto>> GetByIdAsync(Guid projectId, Guid ticketId, Guid userId)
    {
        var access = await CheckReadAccessAsync(projectId, userId);

        if (access.Status != TicketOperationStatus.Success)
        {
            return new(
                access.Status,
                Message: access.Message
            );
        }

        var localNow = TimeZoneInfo.ConvertTimeFromUtc(
            DateTime.UtcNow,
            access.Value!);

        var today = DateOnly.FromDateTime(localNow);

        var ticket = await _db.Tickets
            .AsNoTracking()
            .Where(ticket =>
                ticket.ProjectId == projectId &&
                ticket.Id == ticketId &&
                ticket.Project.Members.Any(member => member.UserId == userId))
            .Select(ticket => new TicketDetailsDto(
                ticket.Id,
                ticket.ProjectId,
                ticket.Name,
                ticket.Description,
                ticket.StepsToReproduce,
                ticket.Priority,
                ticket.Deadline,
                ticket.Status.ToString(),
                ticket.CreatedAtUtc,
                ticket.Status != TicketStatus.Closed && ticket.Deadline < today,
                new ProjectMemberDto(
                    ticket.Author.Id,
                    ticket.Author.UserId,
                    ticket.Author.User.UserName!,
                    "Tester"
                ),
                ticket.History
                    .OrderBy(entry => entry.CreatedAtUtc)
                    .ThenBy(entry => entry.Id)
                    .Select(entry => new TicketHistoryEntryDto(
                        entry.Id,
                        entry.ActorUserId,
                        entry.ActorUser.UserName!,
                        entry.Action,
                        entry.Details,
                        entry.CreatedAtUtc))
                    .ToList()
            ))
            .SingleOrDefaultAsync();

        if (ticket is null)
        {
            return new(TicketOperationStatus.TicketNotFound);
        }

        return new(TicketOperationStatus.Success, ticket);
    }
}