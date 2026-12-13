namespace FamilyTrivia.Infrastructure.Options;

/// <summary>
/// Configuration for Supabase Service Role access (server-side only).
/// </summary>
public sealed class SupabaseOptions
{
    public const string SectionName = "Supabase";

    public string Url { get; set; } = string.Empty;
    public string ServiceRoleKey { get; set; } = string.Empty;
}
