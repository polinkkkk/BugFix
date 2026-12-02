using BugFix.Api.Views.Projects.Dtos;

namespace BugFix.Api.Views.Tickets.Dtos;

public sealed record TicketDto(
    Guid Id,
    Guid ProjectId,
    string Name,
    string Description,
    string StepsToReproduce,
    int Priority,
    DateOnly Deadline,
    string Status,
    DateTime CreatedAtUtc,
    ProjectMemberDto Author
)
{
    public Guid Version { get; init; }
    public IReadOnlyList<ProjectMemberDto> Assignments { get; init; } = Array.Empty<ProjectMemberDto>();
}