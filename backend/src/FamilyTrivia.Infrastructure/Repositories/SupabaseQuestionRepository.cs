using System.Net.Http.Json;
using System.Text.Json.Serialization;
using FamilyTrivia.Core.Entities;
using FamilyTrivia.Core.Enums;
using FamilyTrivia.Core.Interfaces;
using FamilyTrivia.Infrastructure.Options;
using FamilyTrivia.Infrastructure.Supabase;
using Microsoft.Extensions.Options;

namespace FamilyTrivia.Infrastructure.Repositories;

/// <summary>
/// Supabase PostgREST implementation of <see cref="IQuestionRepository"/> using Service Role credentials
/// so <c>correct_answer</c> is readable exclusively on the server.
/// </summary>
public sealed class SupabaseQuestionRepository : IQuestionRepository
{
    private readonly HttpClient _httpClient;

    public SupabaseQuestionRepository(HttpClient httpClient, IOptions<SupabaseOptions> options)
    {
        _httpClient = httpClient;
        SupabaseHttpHelpers.ConfigureClient(_httpClient, options.Value);
    }

    public async Task<Question?> GetByIdAsync(Guid questionId, CancellationToken cancellationToken = default)
    {
        var rows = await _httpClient.GetFromJsonAsync<List<QuestionRow>>(
            $"rest/v1/questions?id=eq.{questionId}&select=*",
            SupabaseHttpHelpers.JsonOptions,
            cancellationToken);

        return rows?.Select(MapQuestion).FirstOrDefault();
    }

    public Task<Question?> GetRandomAsync(
        AgeGroupType ageGroup,
        QuestionType? type = null,
        CancellationToken cancellationToken = default) =>
        GetRandomAsync(ageGroup, type, excludeQuestionIds: null, cancellationToken);

    public async Task<Question?> GetRandomAsync(
        AgeGroupType ageGroup,
        QuestionType? type,
        IReadOnlyCollection<Guid>? excludeQuestionIds,
        CancellationToken cancellationToken = default)
    {
        var filter = $"rest/v1/questions?age_group=eq.{ageGroup.ToDbString()}";
        if (type.HasValue)
        {
            filter += $"&type=eq.{type.Value.ToDbString()}";
        }
        filter += "&select=*";

        var rows = await _httpClient.GetFromJsonAsync<List<QuestionRow>>(
            filter,
            SupabaseHttpHelpers.JsonOptions,
            cancellationToken);

        if (rows is null || rows.Count == 0)
        {
            return null;
        }

        var candidates = excludeQuestionIds is { Count: > 0 }
            ? rows.Where(r => !excludeQuestionIds.Contains(r.Id)).ToList()
            : rows;

        if (candidates.Count == 0)
        {
            candidates = rows;
        }

        var selected = candidates[Random.Shared.Next(candidates.Count)];
        return MapQuestion(selected);
    }

    private static Question MapQuestion(QuestionRow row) => new()
    {
        Id = row.Id,
        AgeGroup = SupabaseHttpHelpers.ParseAgeGroup(row.AgeGroup),
        Type = SupabaseHttpHelpers.ParseQuestionType(row.Type),
        Prompt = row.Prompt,
        Options = row.Options,
        CorrectAnswer = row.CorrectAnswer
    };

    private sealed class QuestionRow
    {
        public Guid Id { get; set; }
        [JsonPropertyName("age_group")] public string AgeGroup { get; set; } = string.Empty;
        public string Type { get; set; } = string.Empty;
        public string Prompt { get; set; } = string.Empty;
        public List<string> Options { get; set; } = new();
        [JsonPropertyName("correct_answer")] public string CorrectAnswer { get; set; } = string.Empty;
    }
}
