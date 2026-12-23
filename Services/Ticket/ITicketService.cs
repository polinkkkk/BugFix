using BugFix.Api.Views.Tickets;
using BugFix.Api.Views.Tickets.Dtos;

namespace BugFix.Api.Services.Tickets;

public interface ITicketService
{
    Task<TicketOperationResult<TicketDto>> CreateAsync(Guid projectId, Guid userId, CreateTicketRequest request);
    
    Task<TicketOperationResult<IReadOnlyList<TicketListItemDto>>> GetAllAsync(Guid projectId, Guid userId, TicketFilterRequest filter);
    
    Task<TicketOperationResult<TicketDetailsDto>> GetByIdAsync(Guid projectId, Guid ticketId, Guid userId);
    
    Task<TicketOperationResult<TicketDetailsDto>> UpdateAsync(Guid projectId, Guid ticketId, Guid userId, UpdateTicketRequest request);
    
    Task<TicketOperationResult<TicketDetailsDto>> TakeAsync(Guid projectId, Guid ticketId, Guid userId, TakeTicketRequest request);
    
    Task<TicketOperationResult<TicketDetailsDto>> SubmitAsync(Guid projectId, Guid ticketId, Guid userId, SubmitTicketRequest request);
    
    Task<TicketOperationResult<TicketDetailsDto>> CloseAsync(Guid projectId, Guid ticketId, Guid userId, CloseTicketRequest request);

    Task<TicketOperationResult<TicketDetailsDto>> ReopenAsync(Guid projectId, Guid ticketId, Guid userId, ReopenTicketRequest request);

    Task<TicketOperationResult<TicketDetailsDto>> ReturnAsync(Guid projectId, Guid ticketId, Guid userId, ReturnTicketRequest request);

    Task<TicketOperationResult<TicketAttachmentDownloadDto>> GetAttachmentAsync(Guid projectId, Guid ticketId, Guid attachmentId, Guid userId);

    Task<TicketOperationResult<TicketAttachmentDto>> UploadDraftAttachmentAsync(Guid projectId, Guid userId, UploadTicketAttachmentRequest request);

    Task<TicketOperationResult<bool>> DeleteDraftAttachmentAsync(Guid projectId, Guid attachmentId, Guid userId);
}