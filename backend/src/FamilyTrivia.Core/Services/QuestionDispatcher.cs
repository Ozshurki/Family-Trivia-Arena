using FamilyTrivia.Core.DTOs;
using FamilyTrivia.Core.Enums;
using FamilyTrivia.Core.Interfaces;

namespace FamilyTrivia.Core.Services;

/// <summary>
/// Dispatches age-appropriate questions and broadcasts client-safe <see cref="QuestionDto"/> payloads (SRP).
/// </summary>
public sealed class QuestionDispatcher
{
    private readonly IQuestionRepository _questionRepository;
    private readonly IRealtimeSync _realtimeSync;

    public QuestionDispatcher(IQuestionRepository questionRepository, IRealtimeSync realtimeSync)
    {
        _questionRepository = questionRepository;
        _realtimeSync = realtimeSync;
    }

    public async Task<QuestionDto> DispatchQuestionAsync(
        Guid roomId,
        AgeGroupType ageGroup,
        QuestionType? preferredType = null,
        CancellationToken cancellationToken = default,
        IReadOnlyCollection<Guid>? excludeQuestionIds = null)
    {
        var question = await _questionRepository.GetRandomAsync(
                ageGroup,
                preferredType,
                excludeQuestionIds,
                cancellationToken)
            ?? throw new InvalidOperationException($"No question available for age group '{ageGroup}'.");

        var dto = question.ToDto();
        await _realtimeSync.BroadcastQuestionAsync(roomId, dto, cancellationToken);
        return dto;
    }
}
