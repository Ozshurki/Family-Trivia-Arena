using FamilyTrivia.Core.Entities;
using FamilyTrivia.Core.Enums;

namespace FamilyTrivia.Core.Interfaces;

/// <summary>
/// Persistence abstraction for trivia questions and action challenges (DIP).
/// </summary>
public interface IQuestionRepository
{
    Task<Question?> GetByIdAsync(Guid questionId, CancellationToken cancellationToken = default);
    Task<Question?> GetRandomAsync(
        AgeGroupType ageGroup,
        QuestionType? type = null,
        CancellationToken cancellationToken = default);

    Task<Question?> GetRandomAsync(
        AgeGroupType ageGroup,
        QuestionType? type,
        IReadOnlyCollection<Guid>? excludeQuestionIds,
        CancellationToken cancellationToken = default) =>
        GetRandomAsync(ageGroup, type, cancellationToken);
}
