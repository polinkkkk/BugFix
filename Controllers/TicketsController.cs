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
    public async Task<IActionResult> GetAll(Guid projectId, [FromQuery] TicketFilterRequest filter)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var result = await _ticketService.GetAllAsync(projectId, userId, filter);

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

    [HttpPost("{ticketId:guid}/reopen")]
    [Consumes("application/json")]
    public async Task<IActionResult> Reopen(Guid projectId, Guid ticketId, [FromBody] ReopenTicketRequest request)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var result = await _ticketService.ReopenAsync(projectId, ticketId, userId, request);

        return ToResponse(result);
    }

    [HttpPost("with-attachments")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(16 * 1024 * 1024)]
    public Task<IActionResult> CreateWithAttachments(Guid projectId, [FromForm] CreateTicketRequest request)
    {
        return Create(projectId, request);
    }

    [HttpPost("{ticketId:guid}/return-with-attachments")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(16 * 1024 * 1024)]
    public Task<IActionResult> ReturnWithAttachments(Guid projectId, Guid ticketId, [FromForm] ReturnTicketRequest request)
    {
        return Return(projectId, ticketId, request);
    }

    [HttpGet("{ticketId:guid}/attachments/{attachmentId:guid}")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> DownloadAttachment(Guid projectId, Guid ticketId, Guid attachmentId)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var result = await _ticketService.GetAttachmentAsync(projectId, ticketId, attachmentId, userId);

        if (result.Status != TicketOperationStatus.Success)
        {
            return ToResponse(result);
        }

        var attachment = result.Value!;
        Response.Headers["X-Content-Type-Options"] = "nosniff";

        return File(attachment.Content, attachment.ContentType, attachment.FileName);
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

    [HttpPost("attachments")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(21 * 1024 * 1024)]
    public async Task<IActionResult> UploadDraftAttachment(Guid projectId, [FromForm] UploadTicketAttachmentRequest request)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var result = await _ticketService.UploadDraftAttachmentAsync(projectId, userId, request);
        return ToResponse(result);
    }

    [HttpDelete("attachments/{attachmentId:guid}")]
    public async Task<IActionResult> DeleteDraftAttachment(Guid projectId, Guid attachmentId)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var result = await _ticketService.DeleteDraftAttachmentAsync(projectId, attachmentId, userId);

        if (result.Status == TicketOperationStatus.Success)
        {
            return NoContent();
        }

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

            case TicketOperationStatus.AttachmentNotFound:
                return Problem(
                    statusCode: StatusCodes.Status404NotFound,
                    title: "Вложение не найдено."
                );

            default:
                throw new InvalidOperationException("Неизвестный результат операции.");
        }
    }
}