using BugFix.Api.Data;
using BugFix.Api.Models;
using BugFix.Api.Views.Projects.Dtos;
using BugFix.Api.Views.Tickets;
using BugFix.Api.Views.Tickets.Dtos;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using System.Text;

namespace BugFix.Api.Services.Tickets;

public sealed class TicketService : ITicketService
{
    private const int MaxAttachmentCount = 3;
    private const int MaxAttachmentSize = 5 * 1024 * 1024;
    private const int MaxDraftAttachmentSize = 20 * 1024 * 1024;
    private static readonly byte[] PngSignature = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
    private static readonly byte[] JpegSignature = [0xFF, 0xD8, 0xFF];
    private readonly ContextDB _db;

    public TicketService(ContextDB db)
    {
        _db = db;
    }

    private static async Task<TicketOperationResult<IReadOnlyList<TicketAttachment>>> ReadAttachmentsAsync(
        IReadOnlyList<IFormFile>? files,
        int maxAttachmentSize = MaxAttachmentSize
    )
    {
        if (files is null || files.Count == 0)
        {
            return new(TicketOperationStatus.Success, Array.Empty<TicketAttachment>());
        }

        if (files.Count > MaxAttachmentCount)
        {
            return new(
                TicketOperationStatus.InvalidRequest,
                Message: "Можно прикрепить не более трёх файлов.",
                Field: "attachments"
            );
        }

        var attachments = new List<TicketAttachment>(files.Count);

        for (var index = 0; index < files.Count; index++)
        {
            var file = files[index];
            var field = $"attachments[{index}]";
            var fileName = Path.GetFileName(file.FileName.Replace('\\', '/')).Trim();

            if (fileName.Length is < 1 or > 255 || fileName.Any(char.IsControl))
            {
                return new(
                    TicketOperationStatus.InvalidRequest,
                    Message: "Укажите корректное имя файла длиной до 255 символов.",
                    Field: field
                );
            }

            if (file.Length <= 0 || file.Length > maxAttachmentSize)
            {
                return new(
                    TicketOperationStatus.InvalidRequest,
                    Message: $"Файл должен быть непустым и весить не более {maxAttachmentSize / (1024 * 1024)} МиБ.",
                    Field: field
                );
            }

            using var buffer = new MemoryStream((int)file.Length);
            await file.CopyToAsync(buffer);
            var content = buffer.ToArray();

            var contentType = Path.GetExtension(fileName).ToLowerInvariant() switch
            {
                ".png" when content.AsSpan().StartsWith(PngSignature) => "image/png",
                ".jpg" or ".jpeg" when content.AsSpan().StartsWith(JpegSignature) => "image/jpeg",
                ".txt" or ".log" when IsUtf8Text(content) => "text/plain",
                ".pdf" when content.AsSpan().StartsWith("%PDF-"u8) => "application/pdf",
                ".webp" when content.Length >= 12
                    && content.AsSpan().StartsWith("RIFF"u8)
                    && content.AsSpan(8, 4).SequenceEqual("WEBP"u8) => "image/webp",
                _ => null
            };

            if (contentType is null)
            {
                return new(
                    TicketOperationStatus.InvalidRequest,
                    Message: "Допустимы PNG, JPEG, а также TXT и LOG в кодировке UTF-8.",
                    Field: field
                );
            }

            attachments.Add(new TicketAttachment
            {
                FileName = fileName,
                ContentType = contentType,
                SizeBytes = content.Length,
                Content = content
            });
        }

        return new(TicketOperationStatus.Success, attachments);
    }

    public async Task<TicketOperationResult<TicketAttachmentDto>> UploadDraftAttachmentAsync(Guid projectId, Guid userId, UploadTicketAttachmentRequest request)
    {
        var ownerId = await GetDraftOwnerIdAsync(projectId, userId);

        if (ownerId is null)
        {
            return new(
                TicketOperationStatus.Forbidden,
                Message: "Загружать вложения может только тестировщик этого ПО."
            );
        }

        var result = await ReadAttachmentsAsync([request.File!], MaxDraftAttachmentSize);

        if (result.Status != TicketOperationStatus.Success)
        {
            return new(result.Status, Message: result.Message, Field: "file");
        }

        var nowUtc = DateTime.UtcNow;
        var attachment = result.Value!.Single();
        attachment.DraftOwnerId = ownerId.Value;
        attachment.DraftExpiresAtUtc = nowUtc.AddDays(1);

        try
        {
            await _db.TicketAttachments
                .Where(item => item.HistoryEntryId == null && item.DraftExpiresAtUtc <= nowUtc)
                .ExecuteDeleteAsync();

            _db.TicketAttachments.Add(attachment);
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
                Message: "ПО или состав команды изменились. Обновите страницу."
            );
        }

        return new(
            TicketOperationStatus.Success,
            new TicketAttachmentDto(
                attachment.Id,
                attachment.FileName,
                attachment.ContentType,
                attachment.SizeBytes)
        );
    }

    public async Task<TicketOperationResult<bool>> DeleteDraftAttachmentAsync(Guid projectId, Guid attachmentId, Guid userId)
    {
        var ownerId = await GetDraftOwnerIdAsync(projectId, userId);

        if (ownerId is null)
        {
            return new(
                TicketOperationStatus.Forbidden,
                Message: "Удалять временные вложения может только тестировщик этого ПО."
            );
        }

        await _db.TicketAttachments
            .Where(attachment =>
                attachment.Id == attachmentId &&
                attachment.DraftOwnerId == ownerId.Value &&
                attachment.HistoryEntryId == null)
            .ExecuteDeleteAsync();

        return new(TicketOperationStatus.Success, true);
    }

    private Task<Guid?> GetDraftOwnerIdAsync(Guid projectId, Guid userId)
    {
        return _db.ProjectMembers
            .OfType<Tester>()
            .Where(member =>
                member.ProjectId == projectId &&
                member.UserId == userId &&
                !member.User.IsTeacher)
            .Select(member => (Guid?)member.Id)
            .SingleOrDefaultAsync();
    }

    private static bool IsUtf8Text(byte[] content)
    {
        if (content.Contains((byte)0))
        {
            return false;
        }

        try
        {
            var encoding = new UTF8Encoding(false, true);
            encoding.GetCharCount(content);
            return true;
        }
        catch (DecoderFallbackException)
        {
            return false;
        }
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

        var attachmentIds = request.AttachmentIds ?? new List<Guid>();

        if (attachmentIds.Contains(Guid.Empty) || attachmentIds.Distinct().Count() != attachmentIds.Count)
        {
            return new(
                TicketOperationStatus.InvalidRequest,
                Message: "Передайте непустые уникальные идентификаторы вложений.",
                Field: "attachmentIds"
            );
        }

        var attachments = await ReadAttachmentsAsync(request.Attachments);

        if (attachments.Status != TicketOperationStatus.Success)
        {
            return new(attachments.Status, Message: attachments.Message, Field: attachments.Field);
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

        var historyEntry = new TicketHistoryEntry
        {
            TicketId = ticket.Id,
            ActorUserId = user.Id,
            Action = "Created",
            Details = "Тикет создан.",
            CreatedAtUtc = nowUtc,
            Attachments = attachments.Value!.ToList()
        };

        ticket.History.Add(historyEntry);
        _db.Tickets.Add(ticket);

        try
        {
            await using var transaction = attachmentIds.Count == 0
                ? null
                : await _db.Database.BeginTransactionAsync();

            await _db.SaveChangesAsync();

            if (transaction is not null)
            {
                var attachedCount = await _db.TicketAttachments
                    .Where(attachment =>
                        attachmentIds.Contains(attachment.Id) &&
                        attachment.DraftOwnerId == author.Id &&
                        attachment.HistoryEntryId == null &&
                        attachment.DraftExpiresAtUtc > nowUtc)
                    .ExecuteUpdateAsync(setters => setters
                        .SetProperty(attachment => attachment.HistoryEntryId, (Guid?)historyEntry.Id)
                        .SetProperty(attachment => attachment.DraftOwnerId, (Guid?)null)
                        .SetProperty(attachment => attachment.DraftExpiresAtUtc, (DateTime?)null));

                if (attachedCount != attachmentIds.Count)
                {
                    return new(
                        TicketOperationStatus.Conflict,
                        Message: "Одно или несколько вложений недоступны. Удалите их из формы и загрузите заново."
                    );
                }

                await transaction.CommitAsync();
            }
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
        )
        {
            Version = ticket.Version
        };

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

    public async Task<TicketOperationResult<IReadOnlyList<TicketListItemDto>>> GetAllAsync(Guid projectId, Guid userId, TicketFilterRequest filter)
    {
        var access = await CheckReadAccessAsync(projectId, userId);

        if (access.Status != TicketOperationStatus.Success)
        {
            return new(access.Status, Message: access.Message);
        }

        if (filter.AssigneeId == Guid.Empty)
        {
            return new(
                TicketOperationStatus.InvalidRequest,
                Message: "Укажите корректный идентификатор ответственного.",
                Field: "assigneeId"
            );
        }

        var localNow = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, access.Value!);
        var today = DateOnly.FromDateTime(localNow);

        var query = _db.Tickets
            .AsNoTracking()
            .Where(ticket =>
                ticket.ProjectId == projectId &&
                ticket.Project.Members.Any(member => member.UserId == userId));

        if (filter.Status is TicketStatus status)
        {
            query = query.Where(ticket => ticket.Status == status);
        }

        if (filter.Priority is int priority)
        {
            query = query.Where(ticket => ticket.Priority == priority);
        }

        if (filter.AssigneeId is Guid assigneeId)
        {
            query = query.Where(ticket =>
                ticket.Assignments.Any(assignment => assignment.DeveloperId == assigneeId));
        }

        var name = filter.Name?.Trim();

        if (!string.IsNullOrEmpty(name))
        {
            var escapedName = name
                .Replace("!", "!!")
                .Replace("%", "!%")
                .Replace("_", "!_");

            var pattern = $"%{escapedName}%";

            query = query.Where(ticket => EF.Functions.ILike(ticket.Name, pattern, "!"));
        }

        var tickets = await query
            .OrderByDescending(ticket => ticket.CreatedAtUtc)
            .ThenByDescending(ticket => ticket.Id)
            .Select(ticket => new TicketListItemDto(
                ticket.Id,
                ticket.ProjectId,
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
                    "Tester"))
            {
                Version = ticket.Version,
                Release = ticket.Release,

                Assignments = ticket.Assignments
                    .OrderBy(assignment => assignment.Developer.User.UserName)
                    .ThenBy(assignment => assignment.DeveloperId)
                    .Select(assignment => new ProjectMemberDto(
                        assignment.DeveloperId,
                        assignment.Developer.UserId,
                        assignment.Developer.User.UserName!,
                        "Developer"))
                    .ToList()
            })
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
            .AsSplitQuery()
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
                    "Tester"),
                ticket.History
                    .OrderBy(entry => entry.CreatedAtUtc)
                    .ThenBy(entry => entry.Id)
                    .Select(entry => new TicketHistoryEntryDto(
                        entry.Id,
                        entry.ActorUserId,
                        entry.ActorUser.UserName!,
                        entry.Action,
                        entry.Details,
                        entry.CreatedAtUtc)
                    {
                        Attachments = entry.Attachments
                            .OrderBy(attachment => attachment.FileName)
                            .ThenBy(attachment => attachment.Id)
                            .Select(attachment => new TicketAttachmentDto(
                                attachment.Id,
                                attachment.FileName,
                                attachment.ContentType,
                                attachment.SizeBytes))
                            .ToList()
                    })
                    .ToList()
            )
            {
                Version = ticket.Version,
                Release = ticket.Release,
                CommitLinks = ticket.CommitLinks,

                Assignments = ticket.Assignments
                    .OrderBy(assignment => assignment.Developer.User.UserName)
                    .ThenBy(assignment => assignment.DeveloperId)
                    .Select(assignment => new ProjectMemberDto(
                        assignment.DeveloperId,
                        assignment.Developer.UserId,
                        assignment.Developer.User.UserName!,
                        "Developer"))
                    .ToList()
            })
            .SingleOrDefaultAsync();

        if (ticket is null)
        {
            return new(TicketOperationStatus.TicketNotFound);
        }

        return new(TicketOperationStatus.Success, ticket);
    }

    public async Task<TicketOperationResult<TicketAttachmentDownloadDto>> GetAttachmentAsync(Guid projectId, Guid ticketId, Guid attachmentId, Guid userId)
    {
        var access = await CheckReadAccessAsync(projectId, userId);

        if (access.Status != TicketOperationStatus.Success)
        {
            return new(access.Status, Message: access.Message);
        }

        var attachment = await _db.TicketAttachments
            .AsNoTracking()
            .Where(attachment =>
                attachment.Id == attachmentId &&
                attachment.HistoryEntry != null &&
                attachment.HistoryEntry.TicketId == ticketId &&
                attachment.HistoryEntry.Ticket.ProjectId == projectId &&
                attachment.HistoryEntry.Ticket.Project.Members.Any(member => member.UserId == userId))
            .Select(attachment => new TicketAttachmentDownloadDto(
                attachment.FileName,
                attachment.ContentType,
                attachment.Content))
            .SingleOrDefaultAsync();

        if (attachment is null)
        {
            return new(TicketOperationStatus.AttachmentNotFound);
        }

        return new(TicketOperationStatus.Success, attachment);
    }

    private void AddTicketNotifications(
        Guid projectId,
        TicketHistoryEntry historyEntry,
        IEnumerable<Guid> recipientUserIds,
        string message,
        string? type = null
    )
    {
        _db.Notifications.AddRange(recipientUserIds
            .Distinct()
            .Select(recipientUserId => new Notification
            {
                RecipientUserId = recipientUserId,
                ProjectId = projectId,
                TicketHistoryEntryId = historyEntry.Id,
                Type = type ?? historyEntry.Action,
                Message = message,
                CreatedAtUtc = historyEntry.CreatedAtUtc
            }));
    }

    public async Task<TicketOperationResult<TicketDetailsDto>> SubmitAsync(Guid projectId, Guid ticketId, Guid userId, SubmitTicketRequest request)
    {
        var access = await CheckReadAccessAsync(projectId, userId);

        if (access.Status != TicketOperationStatus.Success)
        {
            return new(access.Status, Message: access.Message);
        }

        var developer = await _db.ProjectMembers
            .OfType<Developer>()
            .AsNoTracking()
            .Where(member =>
                member.ProjectId == projectId &&
                member.UserId == userId &&
                !member.User.IsTeacher)
            .Select(member => new { member.Id })
            .SingleOrDefaultAsync();

        if (developer is null)
        {
            return new(
                TicketOperationStatus.Forbidden,
                Message: "Отправить исправление может только разработчик этого ПО."
            );
        }

        var ticket = await _db.Tickets
            .Include(ticket => ticket.Assignments)
            .Include(ticket => ticket.Author)
            .SingleOrDefaultAsync(ticket =>
                ticket.ProjectId == projectId &&
                ticket.Id == ticketId);

        if (ticket is null)
        {
            return new(TicketOperationStatus.TicketNotFound);
        }

        if (request.Version is null || request.Version == Guid.Empty)
        {
            return new(
                TicketOperationStatus.InvalidRequest,
                Message: "Укажите версию тикета из актуальной карточки.",
                Field: "version"
            );
        }

        if (request.Version.Value != ticket.Version)
        {
            return new(
                TicketOperationStatus.Conflict,
                Message: "Тикет уже изменён. Обновите карточку перед отправкой."
            );
        }

        if (ticket.Status != TicketStatus.InProgress)
        {
            return new(
                TicketOperationStatus.Conflict,
                Message: "Отправить на проверку можно только тикет со статусом «В работе»."
            );
        }

        if (!ticket.Assignments.Any(assignment => assignment.DeveloperId == developer.Id))
        {
            return new(
                TicketOperationStatus.Forbidden,
                Message: "Отправить исправление может только ответственный разработчик."
            );
        }

        var release = request.Release?.Trim();

        if (string.IsNullOrWhiteSpace(release) || release.Length > 100)
        {
            return new(
                TicketOperationStatus.InvalidRequest,
                Message: "Укажите релиз длиной от 1 до 100 символов.",
                Field: "release"
            );
        }

        if (request.CommitLinks is null || request.CommitLinks.Count is < 1 or > 10)
        {
            return new(
                TicketOperationStatus.InvalidRequest,
                Message: "Добавьте от 1 до 10 ссылок на коммиты или MR.",
                Field: "commitLinks"
            );
        }

        var links = new List<string>();
        var uniqueLinks = new HashSet<string>(StringComparer.Ordinal);

        for (var index = 0; index < request.CommitLinks.Count; index++)
        {
            var link = request.CommitLinks[index]?.Trim();

            if (string.IsNullOrWhiteSpace(link) ||
                link.Length > 500 ||
                !Uri.TryCreate(link, UriKind.Absolute, out var uri) ||
                (uri.Scheme != Uri.UriSchemeHttp &&
                uri.Scheme != Uri.UriSchemeHttps) ||
                string.IsNullOrWhiteSpace(uri.Host)
            )
            {
                return new(
                    TicketOperationStatus.InvalidRequest,
                    Message: "Укажите абсолютную HTTP/HTTPS-ссылку длиной до 500 символов.",
                    Field: $"commitLinks[{index}]"
                );
            }

            if (!uniqueLinks.Add(link))
            {
                return new(
                    TicketOperationStatus.InvalidRequest,
                    Message: "Ссылки на коммиты или MR не должны повторяться.",
                    Field: $"commitLinks[{index}]"
                );
            }

            links.Add(link);
        }

        ticket.Release = release;
        ticket.CommitLinks = links.ToArray();
        ticket.Status = TicketStatus.InReview;
        ticket.Version = Guid.NewGuid();

        var historyEntry = new TicketHistoryEntry
        {
            TicketId = ticket.Id,
            ActorUserId = userId,
            Action = "SubmittedForReview",
            Details = $"Статус: В работе --> На проверке.\nРелиз: {release}.\nСсылки на коммиты/MR:\n{string.Join("\n", links)}",
            CreatedAtUtc = DateTime.UtcNow
        };

        _db.TicketHistoryEntries.Add(historyEntry);

        AddTicketNotifications(
            projectId,
            historyEntry,
            [ticket.Author.UserId],
            $"Тикет «{ticket.Name}» отправлен на проверку."
        );
        
        try
        {
            await _db.SaveChangesAsync();
        }
        catch (DbUpdateConcurrencyException)
        {
            return new(
                TicketOperationStatus.Conflict,
                Message: "Тикет изменён другим пользователем. Обновите карточку."
            );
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

        return await GetByIdAsync(projectId, ticketId, userId);
    }

    public async Task<TicketOperationResult<TicketDetailsDto>> TakeAsync(Guid projectId, Guid ticketId, Guid userId, TakeTicketRequest request)
    {
        var access = await CheckReadAccessAsync(projectId, userId);

        if (access.Status != TicketOperationStatus.Success)
        {
            return new(
                access.Status,
                Message: access.Message
            );
        }

        var developer = await _db.ProjectMembers
            .OfType<Developer>()
            .AsNoTracking()
            .Where(member => member.ProjectId == projectId && member.UserId == userId && !member.User.IsTeacher)
            .Select(member => new { member.Id })
            .SingleOrDefaultAsync();

        if (developer is null)
        {
            return new(
                TicketOperationStatus.Forbidden,
                Message: "Взять тикет в работу может только разработчик этого ПО."
            );
        }

        var ticket = await _db.Tickets
            .Include(ticket => ticket.Assignments)
            .SingleOrDefaultAsync(ticket => ticket.ProjectId == projectId && ticket.Id == ticketId);

        if (ticket is null)
        {
            return new(TicketOperationStatus.TicketNotFound);
        }

        if (request.Version!.Value != ticket.Version)
        {
            return new(
                TicketOperationStatus.Conflict,
                Message: "Тикет уже изменён. Обновите карточку."
            );
        }

        if (ticket.Status != TicketStatus.New)
        {
            return new(
                TicketOperationStatus.Conflict,
                Message: "Взять в работу можно только тикет со статусом «Новый»."
            );
        }

        var isFree = ticket.Assignments.Count == 0;

        var assignedToCurrentDeveloper = ticket.Assignments.Any(assignment => assignment.DeveloperId == developer.Id);

        if (!isFree && !assignedToCurrentDeveloper)
        {
            return new(
                TicketOperationStatus.Forbidden,
                Message: "Тикет назначен другим разработчикам."
            );
        }

        if (isFree)
        {
            _db.TicketAssignments.Add(new TicketAssignment
            {
                TicketId = ticket.Id,
                DeveloperId = developer.Id
            });
        }

        ticket.Status = TicketStatus.InProgress;
        ticket.Version = Guid.NewGuid();

        _db.TicketHistoryEntries.Add(new TicketHistoryEntry
        {
            TicketId = ticket.Id,
            ActorUserId = userId,
            Action = "TakenInWork",
            Details = isFree
                ? "Статус: Новый --> В работе. Разработчик назначил себя ответственным."
                : "Статус: Новый --> В работе. Состав ответственных сохранён.",
            CreatedAtUtc = DateTime.UtcNow
        });

        try
        {
            await _db.SaveChangesAsync();
        }
        catch (DbUpdateConcurrencyException)
        {
            return new(
                TicketOperationStatus.Conflict,
                Message: "Тикет уже взят в работу или изменён. Обновите карточку."
            );
        }
        catch (DbUpdateException exception) when (
            exception.InnerException is PostgresException
            {
                SqlState: PostgresErrorCodes.UniqueViolation,
                ConstraintName: "PK_TicketAssignments"
            })
        {
            return new(
                TicketOperationStatus.Conflict,
                Message: "Назначение уже изменилось. Обновите карточку."
            );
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

        return await GetByIdAsync(projectId, ticketId, userId);
    }

    public async Task<TicketOperationResult<TicketDetailsDto>> UpdateAsync(Guid projectId, Guid ticketId, Guid userId, UpdateTicketRequest request)
    {
        var access = await CheckReadAccessAsync(projectId, userId);

        if (access.Status != TicketOperationStatus.Success)
        {
            return new(
                access.Status,
                Message: access.Message
            );
        }

        var isTeamLead = await _db.ProjectMembers
            .OfType<TeamLead>()
            .AnyAsync(member => member.ProjectId == projectId && member.UserId == userId && !member.User.IsTeacher);

        if (!isTeamLead)
        {
            return new(
                TicketOperationStatus.Forbidden,
                Message: "Редактировать тикет может только тимлид этого ПО."
            );
        }

        var ticket = await _db.Tickets
            .Include(ticket => ticket.Assignments)
                .ThenInclude(assignment => assignment.Developer)
                    .ThenInclude(developer => developer.User)
            .SingleOrDefaultAsync(ticket => ticket.ProjectId == projectId && ticket.Id == ticketId);

        if (ticket is null)
        {
            return new(TicketOperationStatus.TicketNotFound);
        }

        if (ticket.Status == TicketStatus.Closed)
        {
            return new(
                TicketOperationStatus.Conflict,
                Message: "Закрытый тикет нельзя редактировать."
            );
        }

        if (request.Version!.Value != ticket.Version)
        {
            return new(
                TicketOperationStatus.Conflict,
                Message: "Тикет уже изменён. Обновите карточку перед сохранением."
            );
        }

        if (request.Priority is null && request.Deadline is null && request.DeveloperIds is null)
        {
            return new(
                TicketOperationStatus.InvalidRequest,
                Message: "Укажите приоритет, дедлайн или ответственных.",
                Field: "ticket"
            );
        }

        var priority = request.Priority ?? ticket.Priority;
        var deadline = request.Deadline ?? ticket.Deadline;

        if (priority is < 1 or > 3)
        {
            return new(
                TicketOperationStatus.InvalidRequest,
                Message: "Приоритет должен быть от 1 до 3.",
                Field: "priority"
            );
        }

        var nowUtc = DateTime.UtcNow;

        var today = DateOnly.FromDateTime(
            TimeZoneInfo.ConvertTimeFromUtc(
                nowUtc,
                access.Value!
            )
        );

        if (deadline < today)
        {
            return new(
                TicketOperationStatus.InvalidRequest,
                Message: "Новый дедлайн не может быть раньше сегодняшней даты.",
                Field: "deadline"
            );
        }

        HashSet<Guid>? requestedDeveloperIds = null;
        Dictionary<Guid, Guid>? requestedDevelopers = null;
        var requestedDeveloperNames = new List<string>();

        if (request.DeveloperIds is not null)
        {
            var ids = request.DeveloperIds;

            if (ids.Count == 0 && (ticket.Status is TicketStatus.InProgress or TicketStatus.InReview))
            {
                return new(
                    TicketOperationStatus.InvalidRequest,
                    Message: "Оставьте хотя бы одного ответственного за тикет.",
                    Field: "developerIds"
                );
            }

            if (ids.Count > 50 || ids.Contains(Guid.Empty) || ids.Distinct().Count() != ids.Count)
            {
                return new(
                    TicketOperationStatus.InvalidRequest,
                    Message: "Можно назначить до 50 разных разработчиков.",
                    Field: "developerIds"
                );
            }

            var developers = await _db.ProjectMembers
                .OfType<Developer>()
                .AsNoTracking()
                .Where(member => member.ProjectId == projectId && ids.Contains(member.Id) && !member.User.IsTeacher)
                .Select(member => new
                {
                    member.Id,
                    member.UserId,
                    UserName = member.User.UserName!
                })
                .ToListAsync();

            if (developers.Count != ids.Count)
            {
                return new(
                    TicketOperationStatus.InvalidRequest,
                    Message: "Все ответственные должны быть разработчиками этого ПО.",
                    Field: "developerIds"
                );
            }

            requestedDeveloperIds = ids.ToHashSet();

            requestedDevelopers = developers.ToDictionary(developer => developer.Id, developer => developer.UserId);

            requestedDeveloperNames = developers
                .Select(developer => developer.UserName)
                .OrderBy(name => name)
                .ToList();
        }

        var changes = new List<string>();

        if (priority != ticket.Priority)
        {
            changes.Add($"Приоритет: {ticket.Priority} --> {priority}.");
            ticket.Priority = priority;
        }

        if (deadline != ticket.Deadline)
        {
            changes.Add($"Дедлайн: {ticket.Deadline:yyyy-MM-dd} --> {deadline:yyyy-MM-dd}.");
            ticket.Deadline = deadline;
        }

        var oldDeveloperIds = ticket.Assignments
            .Select(assignment => assignment.DeveloperId)
            .ToArray();

        if (requestedDeveloperIds is not null && !requestedDeveloperIds.SetEquals(oldDeveloperIds))
        {
            var oldDeveloperNames = await _db.ProjectMembers
                .OfType<Developer>()
                .AsNoTracking()
                .Where(member => oldDeveloperIds.Contains(member.Id))
                .OrderBy(member => member.User.UserName)
                .Select(member => member.User.UserName!)
                .ToListAsync();

            var oldText = oldDeveloperNames.Count == 0
                ? "не назначены"
                : string.Join(", ", oldDeveloperNames);

            var newText = requestedDeveloperNames.Count == 0
                ? "не назначены"
                : string.Join(", ", requestedDeveloperNames);

            changes.Add($"Ответственные: {oldText} --> {newText}.");

            var removedAssignments = ticket.Assignments
                .Where(assignment =>
                    !requestedDeveloperIds.Contains(assignment.DeveloperId))
                .ToArray();

            _db.TicketAssignments.RemoveRange(removedAssignments);

            var addedAssignments = requestedDeveloperIds
                .Except(oldDeveloperIds)
                .Select(developerId => new TicketAssignment
                {
                    TicketId = ticket.Id,
                    DeveloperId = developerId
                });

            _db.TicketAssignments.AddRange(addedAssignments);
        }

        if (changes.Count == 0)
        {
            return await GetByIdAsync(projectId, ticketId, userId);
        }

        if (!string.IsNullOrWhiteSpace(request.ChangeReason))
        {
            changes.Add($"Основание изменения: {request.ChangeReason.Trim()}");
        }

        ticket.Version = Guid.NewGuid();

        var historyEntry = new TicketHistoryEntry
        {
            TicketId = ticket.Id,
            ActorUserId = userId,
            Action = "Updated",
            Details = string.Join("\n", changes),
            CreatedAtUtc = nowUtc
        };

        _db.TicketHistoryEntries.Add(historyEntry);

        var newlyAssignedUserIds = requestedDevelopers?
            .Where(developer => !oldDeveloperIds.Contains(developer.Key))
            .Select(developer => developer.Value)
            .ToArray() ?? [];
        var recipientUserIds = requestedDevelopers?.Values.AsEnumerable()
            ?? ticket.Assignments.Select(assignment => assignment.Developer.UserId);

        AddTicketNotifications(
            projectId,
            historyEntry,
            recipientUserIds.Except(newlyAssignedUserIds),
            $"Тимлид обновил тикет «{ticket.Name}»."
        );
        AddTicketNotifications(
            projectId,
            historyEntry,
            newlyAssignedUserIds,
            $"Тимлид назначил вас ответственным за тикет «{ticket.Name}».",
            "Assigned"
        );

        try
        {
            await _db.SaveChangesAsync();
        }
        catch (DbUpdateConcurrencyException)
        {
            return new(
                TicketOperationStatus.Conflict,
                Message: "Тикет изменён другим пользователем. Обновите карточку."
            );
        }
        catch (DbUpdateException exception) when (
            exception.InnerException is PostgresException
            {
                SqlState: PostgresErrorCodes.UniqueViolation,
                ConstraintName: "PK_TicketAssignments"
            })
        {
            return new(
                TicketOperationStatus.Conflict,
                Message: "Список ответственных изменился. Обновите карточку."
            );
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

        return await GetByIdAsync(projectId, ticketId, userId);
    }

    public Task<TicketOperationResult<TicketDetailsDto>> CloseAsync(Guid projectId, Guid ticketId, Guid userId, CloseTicketRequest request)
    {
        return ReviewAsync(projectId, ticketId, userId, request.Version, ReviewAction.Close);
    }

    public Task<TicketOperationResult<TicketDetailsDto>> ReopenAsync(Guid projectId, Guid ticketId, Guid userId, ReopenTicketRequest request)
    {
        return ReviewAsync(projectId, ticketId, userId, request.Version, ReviewAction.Reopen);
    }

    public Task<TicketOperationResult<TicketDetailsDto>> ReturnAsync(Guid projectId, Guid ticketId, Guid userId, ReturnTicketRequest request)
    {
        return ReviewAsync(
            projectId,
            ticketId,
            userId,
            request.Version,
            ReviewAction.Return,
            request.Comment,
            request.Attachments
        );
    }

    private enum ReviewAction { Close, Return, Reopen }

    private async Task<TicketOperationResult<TicketDetailsDto>> ReviewAsync(
        Guid projectId,
        Guid ticketId,
        Guid userId,
        Guid? version,
        ReviewAction action,
        string? comment = null,
        IReadOnlyList<IFormFile>? files = null
    )
    {
        var access = await CheckReadAccessAsync(projectId, userId);

        if (access.Status != TicketOperationStatus.Success)
        {
            return new(access.Status, Message: access.Message);
        }

        var isTester = await _db.ProjectMembers
            .OfType<Tester>()
            .AnyAsync(member =>
                member.ProjectId == projectId &&
                member.UserId == userId &&
                !member.User.IsTeacher);

        if (!isTester)
        {
            return new(
                TicketOperationStatus.Forbidden,
                Message: "Это действие доступно только тестировщику этого ПО."
            );
        }

        var ticket = await _db.Tickets
            .Include(ticket => ticket.Assignments)
                .ThenInclude(assignment => assignment.Developer)
            .SingleOrDefaultAsync(ticket =>
                ticket.ProjectId == projectId &&
                ticket.Id == ticketId
            );

        if (ticket is null)
        {
            return new(TicketOperationStatus.TicketNotFound);
        }

        if (version is null || version == Guid.Empty)
        {
            return new(
                TicketOperationStatus.InvalidRequest,
                Message: "Укажите версию тикета из актуальной карточки.",
                Field: "version"
            );
        }

        if (version.Value != ticket.Version)
        {
            return new(
                TicketOperationStatus.Conflict,
                Message: "Тикет уже изменён. Обновите карточку перед сохранением."
            );
        }

        var reopening = action == ReviewAction.Reopen;
        if (ticket.Status != (reopening ? TicketStatus.Closed : TicketStatus.InReview))
        {
            return new(
                TicketOperationStatus.Conflict,
                Message: reopening
                    ? "Повторно открыть можно только закрытый тикет."
                    : "Проверить исправление можно только у тикета со статусом «На проверке»."
            );
        }

        comment = comment?.Trim();

        if (action == ReviewAction.Return && (string.IsNullOrWhiteSpace(comment) || comment.Length > 9000))
        {
            return new(
                TicketOperationStatus.InvalidRequest,
                Message: "Укажите причину возврата длиной от 1 до 9000 символов.",
                Field: "comment"
            );
        }

        var attachments = await ReadAttachmentsAsync(files);

        if (attachments.Status != TicketOperationStatus.Success)
        {
            return new(attachments.Status, Message: attachments.Message, Field: attachments.Field);
        }

        var (status, eventName, details, message) = action switch
        {
            ReviewAction.Close => (TicketStatus.Closed, "Closed",
                "Статус: На проверке --> Закрыт.", $"Тикет «{ticket.Name}» закрыт."),
            ReviewAction.Reopen => (TicketStatus.InProgress, "Reopened",
                "Статус: Закрыт --> В работе.", $"Тикет «{ticket.Name}» снова открыт."),
            ReviewAction.Return => (TicketStatus.InProgress, "ReturnedForRework",
                $"Статус: На проверке --> В работе.\nПричина возврата: {comment}",
                $"Тикет «{ticket.Name}» возвращён на доработку."),
            _ => throw new ArgumentOutOfRangeException(nameof(action))
        };

        ticket.Status = status;
        ticket.Version = Guid.NewGuid();

        var historyEntry = new TicketHistoryEntry
        {
            TicketId = ticket.Id,
            ActorUserId = userId,
            Action = eventName,
            Details = details,
            CreatedAtUtc = DateTime.UtcNow,
            Attachments = attachments.Value!.ToList()
        };

        _db.TicketHistoryEntries.Add(historyEntry);

        AddTicketNotifications(
            projectId,
            historyEntry,
            ticket.Assignments.Select(assignment => assignment.Developer.UserId),
            message
        );

        try
        {
            await _db.SaveChangesAsync();
        }
        catch (DbUpdateConcurrencyException)
        {
            return new(
                TicketOperationStatus.Conflict,
                Message: "Тикет изменён другим пользователем. Обновите карточку."
            );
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

        return await GetByIdAsync(projectId, ticketId, userId);
    }
}
