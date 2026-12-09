using BugFix.Api.Views.Projects.Dtos;

namespace BugFix.Api.Views.Tickets.Dtos;

public sealed record TicketListItemDto(
    Guid Id,
    Guid ProjectId,
    string Name,
    int Priority,
    DateOnly Deadline,
    string Status,
    DateTime CreatedAtUtc,
    bool IsOverdue,
    ProjectMemberDto Author
)
{
    public Guid Version { get; init; }
    public string? Release { get; init; }
    public IReadOnlyList<ProjectMemberDto> Assignments { get; init; } = Array.Empty<ProjectMemberDto>();
}