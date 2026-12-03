namespace BugFix.Api.Views.Projects.Dtos;

public sealed record ProjectMemberRemovalDto(
    Guid MemberId,
    string UserName,
    string Role,
    int AssignedTicketsCount,
    IReadOnlyList<ProjectMemberDto> Developers
);