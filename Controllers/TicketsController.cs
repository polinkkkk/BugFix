using System.Security.Claims;
using BugFix.Api.Services.Tickets;
using BugFix.Api.Views.Tickets;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BugFix.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/projects/{projectId:guid}/tickets")]
public sealed class TicketsController : ControllerBase
{
    private readonly ITicketService _ticketService;

    public TicketsController(ITicketService ticketService)
    {
        _ticketService = ticketService;
    }

    [HttpPost]
    [Consumes("application/json")]
    public async Task<IActionResult> Create(Guid projectId, [FromBody] CreateTicketRequest request)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var result = await _ticketService.CreateAsync(projectId, userId, request);

        if (result.Status == TicketOperationStatus.Success)
        {
            return CreatedAtAction(
                nameof(GetById),
                new
                {
                    projectId,
                    ticketId = result.Value!.Id
                },
                result.Value
            );
        }

        return ToResponse(result);
    }

    [HttpGet]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> GetAll(Guid projectId)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var result = await _ticketService.GetAllAsync(projectId, userId);

        return ToResponse(result);
    }

    [HttpGet("{ticketId:guid}")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> GetById(Guid projectId, Guid ticketId)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var result = await _ticketService.GetByIdAsync(projectId, ticketId, userId);

        return ToResponse(result);
    }

    [HttpPatch("{ticketId:guid}")]
    [Consumes("application/json")]
    public async Task<IActionResult> Update(Guid projectId, Guid ticketId, [FromBody] UpdateTicketRequest request)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var result = await _ticketService.UpdateAsync(projectId, ticketId, userId, request);

        return ToResponse(result);
    }

    [HttpPost("{ticketId:guid}/take")]
    [Consumes("application/json")]
    public async Task<IActionResult> Take(Guid projectId, Guid ticketId, [FromBody] TakeTicketRequest request)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var result = await _ticketService.TakeAsync(projectId, ticketId, userId, request);

        return ToResponse(result);
    }

    [HttpPost("{ticketId:guid}/submit")]
    [Consumes("application/json")]
    public async Task<IActionResult> Submit(Guid projectId, Guid ticketId, [FromBody] SubmitTicketRequest request)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var result = await _ticketService.SubmitAsync(projectId, ticketId, userId, request);

        return ToResponse(result);
    }

    [HttpPost("{ticketId:guid}/close")]
    [Consumes("application/json")]
    public async Task<IActionResult> Close(Guid projectId, Guid ticketId, [FromBody] CloseTicketRequest request)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var result = await _ticketService.CloseAsync(projectId, ticketId, userId, request);

        return ToResponse(result);
    }

    [HttpPost("{ticketId:guid}/return")]
    [Consumes("application/json")]
    public async Task<IActionResult> Return(Guid projectId, Guid ticketId, [FromBody] ReturnTicketRequest request)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var result = await _ticketService.ReturnAsync(projectId, ticketId, userId, request);

        return ToResponse(result);
    }

    private bool TryGetUserId(out Guid userId)
    {
        return Guid.TryParse(
            User.FindFirstValue(ClaimTypes.NameIdentifier),
            out userId);
    }

    private IActionResult ToResponse<T>(TicketOperationResult<T> result)
    {
        switch (result.Status)
        {
            case TicketOperationStatus.Success:
                return Ok(result.Value);

            case TicketOperationStatus.Unauthorized:
                return Unauthorized();

            case TicketOperationStatus.ProjectNotFound:
                return Problem(
                    statusCode: StatusCodes.Status404NotFound,
                    title: "ПО не найдено или недоступно."
                );

            case TicketOperationStatus.TicketNotFound:
                return Problem(
                    statusCode: StatusCodes.Status404NotFound,
                    title: "Тикет не найден."
                );

            case TicketOperationStatus.Forbidden:
                return Problem(
                    statusCode: StatusCodes.Status403Forbidden,
                    title: result.Message ?? "Недостаточно прав для действия с тикетом."
                );

            case TicketOperationStatus.InvalidRequest:
                ModelState.AddModelError(
                    result.Field ?? "ticket",
                    result.Message ?? "Некорректные данные."
                );

                return ValidationProblem(ModelState);

            case TicketOperationStatus.Conflict:
                return Problem(
                    statusCode: StatusCodes.Status409Conflict,
                    title: result.Message ?? "Конфликт при работе с тикетом."
                );

            default:
                throw new InvalidOperationException("Неизвестный результат операции.");
        }
    }
}