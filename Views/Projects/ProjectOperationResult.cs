namespace BugFix.Api.Views.Projects;

public enum ProjectOperationStatus
{
    Success,
    Unauthorized,
    NotFound,
    Forbidden,
    InvalidRequest,
    Conflict
}

public sealed record ProjectOperationResult<T>(
    ProjectOperationStatus Status,
    T? Value = default,
    string? Message = null,
    string? Field = null
);