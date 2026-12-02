using System.ComponentModel.DataAnnotations;

namespace BugFix.Api.Views.Tickets;

public sealed class UpdateTicketRequest
{
    [Required(ErrorMessage = "Укажите версию тикета.")]
    public Guid? Version { get; init; }

    [Range(1, 3, ErrorMessage = "Приоритет должен быть от 1 до 3.")]
    public int? Priority { get; init; }

    public DateOnly? Deadline { get; init; }

    [MinLength(1, ErrorMessage = "Выберите хотя бы одного разработчика.")]
    [MaxLength(50, ErrorMessage = "Можно назначить до 50 разработчиков.")]
    public List<Guid>? DeveloperIds { get; init; }
}