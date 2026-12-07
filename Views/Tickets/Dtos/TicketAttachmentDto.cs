namespace BugFix.Api.Views.Tickets.Dtos;

public sealed record TicketAttachmentDto(
    Guid Id,
    string FileName,
    string ContentType,
    int SizeBytes
);