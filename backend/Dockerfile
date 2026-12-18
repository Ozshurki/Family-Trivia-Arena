# Stage 1: Build
FROM mcr.microsoft.com/dotnet/sdk:9.0 AS build
WORKDIR /src

# Copy csproj files first for better layer caching
COPY src/FamilyTrivia.Core/FamilyTrivia.Core.csproj src/FamilyTrivia.Core/
COPY src/FamilyTrivia.Infrastructure/FamilyTrivia.Infrastructure.csproj src/FamilyTrivia.Infrastructure/
COPY src/FamilyTrivia.Api/FamilyTrivia.Api.csproj src/FamilyTrivia.Api/

RUN dotnet restore src/FamilyTrivia.Api/FamilyTrivia.Api.csproj

# Copy source code and publish
COPY src/ src/
RUN dotnet publish src/FamilyTrivia.Api/FamilyTrivia.Api.csproj -c Release -o /app/publish --no-restore

# Stage 2: Runtime
FROM mcr.microsoft.com/dotnet/aspnet:9.0 AS runtime
WORKDIR /app

COPY --from=build /app/publish .

# Use non-root user provided by .NET 9 base image
USER $APP_UID

ENV ASPNETCORE_ENVIRONMENT=Production

# Render injects PORT (defaults to 8080 locally)
EXPOSE 8080
ENTRYPOINT ["sh", "-c", "ASPNETCORE_URLS=http://0.0.0.0:${PORT:-8080} dotnet FamilyTrivia.Api.dll"]
