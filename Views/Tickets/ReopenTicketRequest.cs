using System.ComponentModel.DataAnnotations;

namespace BugFix.Api.Views.Tickets;

public sealed class ReopenTicketRequest
{
    [Required(ErrorMessage = "Укажите версию тикета.")]
    public Guid? Version { get; init; }
}
