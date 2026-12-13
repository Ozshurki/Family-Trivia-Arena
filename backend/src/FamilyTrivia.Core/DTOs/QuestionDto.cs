using FamilyTrivia.Core.Enums;

namespace FamilyTrivia.Core.DTOs;

/// <summary>
/// Client-safe representation of a question that excludes the server-only correct answer.
/// </summary>
public sealed record QuestionDto(
    Guid Id,
    AgeGroupType AgeGroup,
    QuestionType Type,
    string Prompt,
    IReadOnlyList<string> Options);
