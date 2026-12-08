using System.Data;
using BugFix.Api.Data;
using BugFix.Api.Models;
using BugFix.Api.Views.Projects;
using BugFix.Api.Views.Projects.Dtos;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace BugFix.Api.Services.Projects;

public sealed class ProjectMemberService : IProjectMemberService
{
    private readonly ContextDB _db;

    public ProjectMemberService(ContextDB db)
    {
        _db = db;
    }

    public async Task<ProjectMembersResult<IReadOnlyList<AvailableProjectUserDto>>> SearchUsersAsync(
        Guid projectId,
        Guid actorId,
        string search
    )
    {
        var access = await CheckAccessAsync(projectId, actorId);

        if (access != ProjectMembersStatus.Success)
        {
            return new(access);
        }

        var normalizedSearch = search
            .Trim()
            .Normalize()
            .ToUpperInvariant();

        if (normalizedSearch.Length < 2)
        {
            return new(
                ProjectMembersStatus.InvalidRequest,
                Message: "Введите хотя бы два символа для поиска.",
                Field: "search"
            );
        }

        var users = await _db.Users
            .AsNoTracking()
            .Where(user =>
                user.NormalizedUserName != null &&
                user.NormalizedUserName.Contains(normalizedSearch) &&
                !_db.ProjectMembers.Any(member =>
                    member.ProjectId == projectId &&
                    member.UserId == user.Id))
            .OrderBy(user => user.NormalizedUserName)
            .ThenBy(user => user.Id)
            .Take(20)
            .Select(user => new AvailableProjectUserDto(
                user.Id,
                user.UserName!,
                user.IsTeacher
            ))
            .ToListAsync();

        return new(ProjectMembersStatus.Success, users);
    }

    public async Task<ProjectMembersResult<IReadOnlyList<ProjectMemberDto>>> AddMembersAsync(
        Guid projectId,
        Guid actorId,
        AddProjectMembersRequest request
    )
    {
        var access = await CheckAccessAsync(projectId, actorId);

        if (access != ProjectMembersStatus.Success)
        {
            return new(access);
        }

        if (request.Members is null ||
            request.Members.Count is < 1 or > 50 ||
            request.Members.Any(member => member is null || member.UserId == Guid.Empty)
        )
        {
            return new(
                ProjectMembersStatus.InvalidRequest,
                Message: "Укажите от 1 до 50 участников с корректными идентификаторами.",
                Field: "members"
            );
        }

        var userIds = request.Members
            .Select(member => member.UserId)
            .ToArray();

        if (userIds.Distinct().Count() != userIds.Length)
        {
            return new(
                ProjectMembersStatus.InvalidRequest,
                Message: "Один пользователь указан несколько раз.",
                Field: "members"
            );
        }

        var alreadyExists = await _db.ProjectMembers
            .AnyAsync(member => member.ProjectId == projectId && userIds.Contains(member.UserId));

        if (alreadyExists)
        {
            return new(
                ProjectMembersStatus.Conflict,
                Message: "Один из выбранных пользователей уже участвует в ПО."
            );
        }

        var users = await _db.Users
            .AsNoTracking()
            .Where(user => userIds.Contains(user.Id))
            .ToDictionaryAsync(user => user.Id);

        var members = new List<ProjectMember>();
        var addedMembers = new List<ProjectMemberDto>();

        for (var index = 0; index < request.Members.Count; index++)
        {
            var item = request.Members[index];

            if (!users.TryGetValue(item.UserId, out var user))
            {
                return new(
                    ProjectMembersStatus.InvalidRequest,
                    Message: "Пользователь не найден.",
                    Field: $"members[{index}].userId"
                );
            }

            if (item.Role is not ("Tester" or "Developer" or "Teacher"))
            {
                return new(
                    ProjectMembersStatus.InvalidRequest,
                    Message: "Допустимые роли: Tester, Developer, Teacher.",
                    Field: $"members[{index}].role"
                );
            }

            if (user.IsTeacher && item.Role != "Teacher")
            {
                return new(
                    ProjectMembersStatus.InvalidRequest,
                    Message: "Преподавателю доступна только роль Teacher.",
                    Field: $"members[{index}].role"
                );
            }

            if (!user.IsTeacher && item.Role == "Teacher")
            {
                return new(
                    ProjectMembersStatus.InvalidRequest,
                    Message: "Роль Teacher доступна только аккаунту преподавателя.",
                    Field: $"members[{index}].role"
                );
            }

            ProjectMember member = item.Role switch
            {
                "Tester" => new Tester(),
                "Developer" => new Developer(),
                "Teacher" => new Teacher(),
                _ => throw new InvalidOperationException("Неизвестная роль.")
            };

            member.ProjectId = projectId;
            member.UserId = user.Id;

            members.Add(member);

            addedMembers.Add(new ProjectMemberDto(
                member.Id,
                user.Id,
                user.UserName!,
                item.Role
            ));
        }

        _db.ProjectMembers.AddRange(members);

        _db.Notifications.AddRange(members.Select(member => new Notification
        {
            RecipientUserId = member.UserId,
            ProjectId = projectId,
            Type = "AddedToProject",
            Message = "Вас добавили в проект.",
            CreatedAtUtc = DateTime.UtcNow
        }));

        try
        {
            await _db.SaveChangesAsync();
        }
        catch (DbUpdateException exception) when (
            exception.InnerException is PostgresException
            {
                SqlState: PostgresErrorCodes.UniqueViolation,
                ConstraintName: "IX_ProjectMembers_ProjectId_UserId"
            })
        {
            return new(
                ProjectMembersStatus.Conflict,
                Message: "Один из пользователей уже добавлен в ПО. Обновите данные.");
        }

        return new(ProjectMembersStatus.Success, addedMembers);
    }

    public async Task<ProjectMembersResult<ProjectMemberRemovalDto>> GetRemovalDetailsAsync(Guid projectId, Guid actorId, Guid memberId)
    {
        var access = await CheckAccessAsync(projectId, actorId);

        if (access != ProjectMembersStatus.Success)
        {
            return new(access);
        }

        var member = await _db.ProjectMembers
            .AsNoTracking()
            .Where(member => member.Id == memberId && member.ProjectId == projectId)
            .Select(member => new
            {
                member.Id,
                member.User.UserName,
                Role = EF.Property<string>(member, "Role")
            })
            .SingleOrDefaultAsync();

        if (member is null)
        {
            return new(ProjectMembersStatus.MemberNotFound);
        }

        if (member.Role == "TeamLead")
        {
            return new(ProjectMembersStatus.Conflict, Message: "Тимлида нельзя исключить из состава ПО.");
        }

        var assignedCount = member.Role == "Developer"
            ? await _db.TicketAssignments.CountAsync(assignment => assignment.DeveloperId == memberId)
            : 0;

        IReadOnlyList<ProjectMemberDto> developers = Array.Empty<ProjectMemberDto>();

        if (assignedCount > 0)
        {
            developers = await _db.ProjectMembers
                .OfType<Developer>()
                .AsNoTracking()
                .Where(developer => developer.ProjectId == projectId && developer.Id != memberId && !developer.User.IsTeacher)
                .OrderBy(developer => developer.User.UserName)
                .ThenBy(developer => developer.Id)
                .Select(developer => new ProjectMemberDto(
                    developer.Id, developer.UserId, developer.User.UserName!, "Developer"))
                .ToListAsync();
        }

        return new(ProjectMembersStatus.Success, new ProjectMemberRemovalDto(
            member.Id, member.UserName!, member.Role, assignedCount, developers));
    }

    public async Task<ProjectMembersResult<bool>> RemoveMemberAsync(Guid projectId, Guid actorId, Guid memberId, Guid? transferToDeveloperId = null)
    {
        try
        {
            await using var transaction = await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable);

            var access = await CheckAccessAsync(projectId, actorId);

            if (access != ProjectMembersStatus.Success)
            {
                return new(access);
            }

            var member = await _db.ProjectMembers
                .Include(member => member.User)
                .SingleOrDefaultAsync(member => member.Id == memberId && member.ProjectId == projectId);

            if (member is null)
            {
                return new(ProjectMembersStatus.MemberNotFound);
            }

            if (member is TeamLead)
            {
                return new(ProjectMembersStatus.Conflict, Message: "Тимлида нельзя исключить из состава ПО.");
            }

            Developer? replacement = null;

            if (transferToDeveloperId.HasValue)
            {
                if (member is not Developer || transferToDeveloperId == Guid.Empty || transferToDeveloperId == memberId)
                {
                    return new(
                        ProjectMembersStatus.InvalidRequest,
                        Message: "Выберите другого разработчика этого ПО.",
                        Field: "transferToDeveloperId");
                }

                replacement = await _db.ProjectMembers
                    .OfType<Developer>()
                    .AsNoTracking()
                    .Include(developer => developer.User)
                    .SingleOrDefaultAsync(developer =>
                        developer.Id == transferToDeveloperId.Value &&
                        developer.ProjectId == projectId && !developer.User.IsTeacher);

                if (replacement is null)
                {
                    return new(
                        ProjectMembersStatus.InvalidRequest,
                        Message: "Получатель должен быть действующим разработчиком этого ПО.",
                        Field: "transferToDeveloperId");
                }
            }

            var assignedTickets = member is Developer
                ? await _db.Tickets
                    .Include(ticket => ticket.Assignments)
                    .Where(ticket => ticket.ProjectId == projectId &&
                        ticket.Assignments.Any(assignment => assignment.DeveloperId == memberId))
                    .OrderBy(ticket => ticket.Id)
                    .ToListAsync()
                : new List<Ticket>();

            if (assignedTickets.Count > 0 && replacement is null)
            {
                return new(
                    ProjectMembersStatus.Conflict,
                    Message: "У разработчика есть назначенные тикеты. Выберите, кому их передать.");
            }

            var nowUtc = DateTime.UtcNow;

            foreach (var ticket in assignedTickets)
            {
                var oldAssignment = ticket.Assignments.Single(assignment => assignment.DeveloperId == memberId);
                _db.TicketAssignments.Remove(oldAssignment);

                if (!ticket.Assignments.Any(assignment => assignment.DeveloperId == replacement!.Id))
                {
                    _db.TicketAssignments.Add(new TicketAssignment
                    {
                        TicketId = ticket.Id,
                        DeveloperId = replacement!.Id
                    });
                }

                ticket.Version = Guid.NewGuid();
                _db.TicketHistoryEntries.Add(new TicketHistoryEntry
                {
                    TicketId = ticket.Id,
                    ActorUserId = actorId,
                    Action = "AssignmentsTransferred",
                    Details = $"Ответственный: {member.User.UserName} --> {replacement!.User.UserName}. Участник исключён из ПО. Остальные ответственные сохранены.",
                    CreatedAtUtc = nowUtc
                });
            }

            _db.ProjectMembers.Remove(member);
            await _db.SaveChangesAsync();
            await transaction.CommitAsync();

            return new(ProjectMembersStatus.Success, true);
        }
        catch (DbUpdateConcurrencyException)
        {
            return new(ProjectMembersStatus.Conflict, Message: "Тикеты или участники изменились. Обновите команду и повторите удаление.");
        }
        catch (DbUpdateException exception) when (
            exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.ForeignKeyViolation })
        {
            return new(ProjectMembersStatus.Conflict,
                Message: "Участник связан с другими данными ПО либо состав команды изменился. Обновите данные. Автора существующих тикетов исключить нельзя.");
        }
        catch (Exception exception) when (IsConcurrentAssignmentChange(exception))
        {
            return new(ProjectMembersStatus.Conflict, Message: "Назначения или состав команды изменились. Повторите операцию с актуальными данными.");
        }
    }

    private static bool IsConcurrentAssignmentChange(Exception exception)
    {
        for (Exception? current = exception; current is not null; current = current.InnerException)
        {
            if (current is PostgresException
                {
                    SqlState: PostgresErrorCodes.SerializationFailure or PostgresErrorCodes.DeadlockDetected or PostgresErrorCodes.UniqueViolation
                }
            )
            {
                return true;
            }
        }

        return false;
    }

    private async Task<ProjectMembersStatus> CheckAccessAsync(Guid projectId, Guid actorId)
    {
        var actor = await _db.Users
            .AsNoTracking()
            .Where(user => user.Id == actorId)
            .Select(user => new { user.IsTeacher })
            .SingleOrDefaultAsync();

        if (actor is null)
        {
            return ProjectMembersStatus.Unauthorized;
        }

        var projectExists = await _db.Projects
            .AnyAsync(project => project.Id == projectId);

        if (!projectExists)
        {
            return ProjectMembersStatus.ProjectNotFound;
        }

        if (actor.IsTeacher)
        {
            return ProjectMembersStatus.Forbidden;
        }

        var isTeamLead = await _db.ProjectMembers
            .OfType<TeamLead>()
            .AnyAsync(member => member.ProjectId == projectId && member.UserId == actorId);

        return isTeamLead
            ? ProjectMembersStatus.Success
            : ProjectMembersStatus.Forbidden;
    }
}
