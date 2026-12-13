using FamilyTrivia.Core.Entities;

namespace FamilyTrivia.Core.Services;

/// <summary>
/// Server-authoritative answer validation (SRP).
/// </summary>
public sealed class AnswerEvaluator
{
    public bool Evaluate(Question question, string? selectedOption)
    {
        if (string.IsNullOrWhiteSpace(selectedOption))
        {
            return false;
        }

        return string.Equals(
            question.CorrectAnswer.Trim(),
            selectedOption.Trim(),
            StringComparison.OrdinalIgnoreCase);
    }
}
