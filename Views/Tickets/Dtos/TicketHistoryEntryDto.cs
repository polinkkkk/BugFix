namespace BugFix.Api.Views.Tickets.Dtos;

public sealed record TicketHistoryEntryDto(
    Guid Id,
    Guid ActorUserId,
    string ActorUserName,
    string Action,
    string Details,
    DateTime CreatedAtUtc
)
{
    public IReadOnlyList<TicketAttachmentDto> Attachments { get; init; } = Array.Empty<TicketAttachmentDto>();
}