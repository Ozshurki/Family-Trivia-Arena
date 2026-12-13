using FamilyTrivia.Core.DTOs;
using FamilyTrivia.Core.Interfaces;
using FamilyTrivia.Infrastructure.Options;
using FamilyTrivia.Infrastructure.Supabase;
using Microsoft.Extensions.Options;

namespace FamilyTrivia.Infrastructure.Realtime;

/// <summary>
/// Pushes real-time broadcast messages to Supabase Realtime REST API using Service Role credentials.
/// </summary>
public sealed class SupabaseRealtimeSync : IRealtimeSync
{
    private readonly HttpClient _httpClient;

    public SupabaseRealtimeSync(HttpClient httpClient, IOptions<SupabaseOptions> options)
    {
        _httpClient = httpClient;
        SupabaseHttpHelpers.ConfigureClient(_httpClient, options.Value);
    }

    public Task BroadcastRoomEventAsync(
        Guid roomId,
        string eventName,
        object payload,
        CancellationToken cancellationToken = default) =>
        SendBroadcastAsync($"room:{roomId}", eventName, payload, cancellationToken);

    public Task BroadcastQuestionAsync(
        Guid roomId,
        QuestionDto question,
        CancellationToken cancellationToken = default) =>
        SendBroadcastAsync($"room:{roomId}", "question_dispatched", question, cancellationToken);

    private async Task SendBroadcastAsync(
        string topic,
        string eventName,
        object payload,
        CancellationToken cancellationToken)
    {
        if (_httpClient.BaseAddress is null)
        {
            return;
        }

        using var request = new HttpRequestMessage(HttpMethod.Post, "realtime/v1/api/broadcast")
        {
            Content = SupabaseHttpHelpers.ToJsonContent(new
            {
                messages = new[]
                {
                    new
                    {
                        topic,
                        @event = eventName,
                        payload
                    }
                }
            })
        };

        using var response = await _httpClient.SendAsync(request, cancellationToken);
        response.EnsureSuccessStatusCode();
    }
}
