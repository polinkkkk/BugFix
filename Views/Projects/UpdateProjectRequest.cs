using System.ComponentModel.DataAnnotations;

namespace BugFix.Api.Views.Projects;

public sealed class UpdateProjectRequest
{
    [StringLength(200, MinimumLength = 1, ErrorMessage = "Название должно содержать от 1 до 200 символов.")]
    public string? Name { get; init; }

    [StringLength(2048, MinimumLength = 1, ErrorMessage = "Ссылка должна содержать от 1 до 2048 символов.")]
    [Url(ErrorMessage = "Укажите корректную ссылку на репозиторий.")]
    public string? RepositoryUrl { get; init; }
}