using System.Net.Http.Headers;
namespace BugFix.Api.Services.PasswordReset;

public sealed class ResendPasswordResetEmailSender(HttpClient httpClient, IConfiguration configuration) : IPasswordResetEmailSender
{
    public async Task SendAsync(string email, string resetLink)
    {
        var apiKey = configuration["PasswordReset:ResendApiKey"]
            ?? throw new InvalidOperationException("Не настроен API-ключ Resend.");

        var from = configuration["PasswordReset:From"]
            ?? throw new InvalidOperationException("Не настроен адрес отправителя.");

        using var request = new HttpRequestMessage(HttpMethod.Post, "https://api.resend.com/emails");

        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", apiKey);
        request.Content = JsonContent.Create(new
        {
            from,
            to = new[] { email },
            subject = "Восстановление пароля BugFix",
            text = $"Для установки нового пароля перейдите по ссылке:\n\n{resetLink}"
        });

        using var response = await httpClient.SendAsync(request);
        response.EnsureSuccessStatusCode();
    }
}