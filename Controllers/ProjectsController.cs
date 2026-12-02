using System.Security.Claims;
using BugFix.Api.Services.Projects;
using BugFix.Api.Views.Projects;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BugFix.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/projects")]
public sealed class ProjectsController : ControllerBase
{
    private readonly IProjectService _projectService;

    public ProjectsController(IProjectService projectService)
    {
        _projectService = projectService;
    }

    [HttpPost]
    [Consumes("application/json")]
    public async Task<IActionResult> Create([FromBody] CreateProjectRequest request)
    {
        var userIdClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);

        if (!Guid.TryParse(userIdClaim, out var userId))
        {
            return Unauthorized();
        }

        var result = await _projectService.CreateProjectAsync(userId, request);

        if (result.UserNotFound)
        {
            return Unauthorized();
        }

        if (result.IsForbidden)
        {
            return Problem(
                statusCode: StatusCodes.Status403Forbidden,
                title: "Преподаватель не может создавать ПО."
            );
        }

        if (result.IsConflict)
        {
            return Problem(
                statusCode: StatusCodes.Status409Conflict,
                title: "ПО с таким названием уже существует."
            );
        }

        return StatusCode(
            StatusCodes.Status201Created,
            result.Project
        );
    }

    [HttpGet]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<ActionResult> GetMyProjects()
    {
        if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
        {
            return Unauthorized();
        }

        var projects = await _projectService.GetMyProjectsAsync(userId);

        return Ok(projects);
    }

    [HttpGet("{projectId:guid}")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<ActionResult> GetById(Guid projectId)
    {
        if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
        {
            return Unauthorized();
        }

        var project = await _projectService.GetProjectByIdAsync(projectId, userId);

        if (project is null)
        {
            return Problem(
                statusCode: StatusCodes.Status404NotFound,
                title: "ПО не найдено."
            );
        }

        return Ok(project);
    }

    [HttpPatch("{projectId:guid}")]
    [Consumes("application/json")]
    public async Task<IActionResult> Update(Guid projectId, [FromBody] UpdateProjectRequest request)
    {
        if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
        {
            return Unauthorized();
        }

        var result = await _projectService.UpdateAsync(projectId, userId, request);

        return ToOperationResponse(result);
    }

    [HttpDelete("{projectId:guid}")]
    public async Task<IActionResult> Delete(Guid projectId, [FromQuery] bool confirm = false)
    {
        if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
        {
            return Unauthorized();
        }

        var result = await _projectService.DeleteAsync(projectId, userId, confirm);

        if (result.Status == ProjectOperationStatus.Success)
        {
            return NoContent();
        }

        return ToOperationResponse(result);
    }

    private IActionResult ToOperationResponse<T>(ProjectOperationResult<T> result)
    {
        switch (result.Status)
        {
            case ProjectOperationStatus.Success:
                return Ok(result.Value);

            case ProjectOperationStatus.Unauthorized:
                return Unauthorized();

            case ProjectOperationStatus.NotFound:
                return Problem(
                    statusCode: StatusCodes.Status404NotFound,
                    title: result.Message ?? "ПО не найдено."
                );

            case ProjectOperationStatus.Forbidden:
                return Problem(
                    statusCode: StatusCodes.Status403Forbidden,
                    title: "Действие доступно только тимлиду этого ПО."
                );

            case ProjectOperationStatus.InvalidRequest:
                ModelState.AddModelError(
                    result.Field ?? "project",
                    result.Message ?? "Некорректные данные."
                );

                return ValidationProblem(ModelState);

            case ProjectOperationStatus.Conflict:
                return Problem(
                    statusCode: StatusCodes.Status409Conflict,
                    title: result.Message ?? "Конфликт при изменении ПО."
                );

            default:
                throw new InvalidOperationException("Неизвестный результат операции.");
        }
    }
}