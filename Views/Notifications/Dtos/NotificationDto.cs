namespace BugFix.Api.Views.Notifications.Dtos;

public sealed record NotificationDto(
    Guid Id,
    string Type,
    string Message,
    Guid ProjectId,
    string ProjectName,
    Guid? TicketId,
    Guid? TicketHistoryEntryId,
    DateTime CreatedAtUtc,
    DateTime? ReadAtUtc
);