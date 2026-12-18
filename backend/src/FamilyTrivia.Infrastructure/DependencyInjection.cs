using FamilyTrivia.Core.Interfaces;
using FamilyTrivia.Core.Services;
using FamilyTrivia.Core.Strategies;
using FamilyTrivia.Infrastructure.BackgroundServices;
using FamilyTrivia.Infrastructure.Options;
using FamilyTrivia.Infrastructure.Realtime;
using FamilyTrivia.Infrastructure.Repositories;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace FamilyTrivia.Infrastructure;

/// <summary>
/// Dependency injection registration for Core game services and Supabase Infrastructure.
/// </summary>
public static class DependencyInjection
{
    public static IServiceCollection AddFamilyTriviaBackend(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        services.Configure<SupabaseOptions>(configuration.GetSection(SupabaseOptions.SectionName));

        services.AddHttpClient<IRoomRepository, SupabaseRoomRepository>();
        services.AddHttpClient<IQuestionRepository, SupabaseQuestionRepository>();
        services.AddHttpClient<IRealtimeSync, SupabaseRealtimeSync>();

        services.AddSingleton(TimeProvider.System);
        services.AddScoped<IGameModeStrategy, TerritoriesStrategy>();
        services.AddScoped<IGameModeStrategy, TickingBombStrategy>();
        services.AddScoped<IGameModeStrategy, MonsterBattleStrategy>();
        services.AddScoped<IGameModeStrategy, MapRaceStrategy>();
        services.AddScoped<IGameModeStrategy, MemoryStrategy>();
        services.AddScoped<IGameModeStrategy, ScavengerStrategy>();

        services.AddScoped<RoomManager>();
        services.AddScoped<QuestionDispatcher>();
        services.AddScoped<AnswerEvaluator>();
        services.AddScoped<AbilityEvaluator>();
        services.AddScoped<StateBroadcaster>();
        services.AddScoped<GameOrchestrator>();

        services.AddHostedService<GameTimerBackgroundService>();
        services.AddHostedService<DailyRoomCleanupBackgroundService>();

        return services;
    }
}
