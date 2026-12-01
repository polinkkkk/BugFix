namespace BugFix.Api.Views.Tickets.Dtos;

public sealed record TicketHistoryEntryDto(
    Guid Id,
    Guid ActorUserId,
    string ActorUserName,
    string Action,
    string Details,
    DateTime CreatedAtUtc
);