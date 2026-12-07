namespace BugFix.Api.Views.Tickets;

public enum TicketOperationStatus
{
    Success,
    Unauthorized,
    ProjectNotFound,
    Forbidden,
    InvalidRequest,
    Conflict,
    TicketNotFound,
    AttachmentNotFound
}

public sealed record TicketOperationResult<T>(
    TicketOperationStatus Status,
    T? Value = default,
    string? Message = null,
    string? Field = null
);