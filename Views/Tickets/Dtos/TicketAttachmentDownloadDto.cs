namespace BugFix.Api.Views.Tickets.Dtos;

public sealed record TicketAttachmentDownloadDto(
    string FileName,
    string ContentType,
    byte[] Content
);