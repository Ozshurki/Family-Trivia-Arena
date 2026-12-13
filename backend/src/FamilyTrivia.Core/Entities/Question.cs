using FamilyTrivia.Core.DTOs;
using FamilyTrivia.Core.Enums;

namespace FamilyTrivia.Core.Entities;

/// <summary>
/// Represents a trivia question or family action challenge (<c>public.questions</c>).
/// Note: <see cref="CorrectAnswer"/> is server-authoritative and must never be exposed to clients.
/// </summary>
public sealed class Question
{
    public Guid Id { get; set; }
    public AgeGroupType AgeGroup { get; set; }
    public QuestionType Type { get; set; }
    public string Prompt { get; set; } = string.Empty;
    public IReadOnlyList<string> Options { get; set; } = Array.Empty<string>();
    public string CorrectAnswer { get; set; } = string.Empty;

    /// <summary>
    /// Projects this entity to a client-safe DTO without <see cref="CorrectAnswer"/>.
    /// </summary>
    public QuestionDto ToDto() => new(Id, AgeGroup, Type, Prompt, Options);
}
