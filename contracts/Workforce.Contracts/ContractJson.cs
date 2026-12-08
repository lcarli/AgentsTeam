using System.Reflection;
using System.Text.Json;
using System.Text.Json.Serialization;
using Json.Schema;

namespace Workforce.Contracts;

public static class ContractJson
{
    public static JsonSerializerOptions Options { get; } = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower,
        PropertyNameCaseInsensitive = false,
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
        RespectNullableAnnotations = true,
        RespectRequiredConstructorParameters = true,
        WriteIndented = true,
        Converters = { new ExactInt32Converter(), new ExactInt64Converter(), new FiniteDoubleConverter() }
    };

    private static readonly IReadOnlyDictionary<Type, JsonSchema> Schemas =
        new[] { typeof(TaskBrief), typeof(TeamResult), typeof(ApprovalRequest), typeof(MemoryEntry) }
        .ToDictionary(type => type, LoadSchema);

    public static string Serialize<T>(T value) => JsonSerializer.Serialize(value, Options);

    public static T Read<T>(string json)
    {
        try
        {
            using var document = JsonDocument.Parse(json);
            RejectDuplicateProperties(document.RootElement);
            if (Schemas.TryGetValue(typeof(T), out var schema))
            {
                var result = schema.Evaluate(document.RootElement, new EvaluationOptions { OutputFormat = OutputFormat.List });
                if (!result.IsValid)
                {
                    throw new ContractException($"Invalid {typeof(T).Name}: {JsonSerializer.Serialize(result)}");
                }
            }

            var value = JsonSerializer.Deserialize<T>(json, Options)
                ?? throw new ContractException($"Null {typeof(T).Name} is not valid.");
            if (value is TaskBrief brief)
            {
                ValidateBrief(brief);
            }

            return value;
        }
        catch (JsonException exception)
        {
            throw new ContractException($"Malformed {typeof(T).Name}: {exception.Message}");
        }
    }

    public static void Validate<T>(T value)
    {
        if (!Schemas.ContainsKey(typeof(T)))
        {
            throw new ContractException($"No wire contract is registered for {typeof(T).Name}.");
        }

        try
        {
            Read<T>(Serialize(value));
        }
        catch (ArgumentException exception)
        {
            throw new ContractException($"Invalid {typeof(T).Name}: {exception.Message}");
        }
        catch (JsonException exception)
        {
            throw new ContractException($"Invalid {typeof(T).Name}: {exception.Message}");
        }
    }

    public static string SchemaText<T>() => ReadSchemaText(typeof(T));

    private static JsonSchema LoadSchema(Type type) => JsonSchema.FromText(ReadSchemaText(type));

    private static string ReadSchemaText(Type type)
    {
        var assembly = Assembly.GetExecutingAssembly();
        var resource = assembly.GetManifestResourceNames()
            .Single(name => name.EndsWith($".{type.Name}.schema.json", StringComparison.Ordinal));
        using var stream = assembly.GetManifestResourceStream(resource)
            ?? throw new InvalidOperationException($"Missing contract resource: {resource}");
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }

    private static void ValidateBrief(TaskBrief brief)
    {
        if (!double.IsFinite(brief.Budget.Minutes) || brief.Budget.Minutes <= 0 || brief.Budget.Minutes > 120)
        {
            throw new ContractException("Budget minutes must remain finite and positive after numeric conversion.");
        }

        foreach (var path in brief.Scope.In)
        {
            ContractPath.RequireCanonical(path);
        }

        if (brief.Scope.In.Distinct(StringComparer.OrdinalIgnoreCase).Count() != brief.Scope.In.Length)
        {
            throw new ContractException("Duplicate scope paths are not allowed.");
        }
    }

    private static void RejectDuplicateProperties(JsonElement element)
    {
        if (element.ValueKind == JsonValueKind.Object)
        {
            var names = new HashSet<string>(StringComparer.Ordinal);
            foreach (var property in element.EnumerateObject())
            {
                if (!names.Add(property.Name))
                {
                    throw new ContractException($"Duplicate property: {property.Name}");
                }

                RejectDuplicateProperties(property.Value);
            }
        }
        else if (element.ValueKind == JsonValueKind.Array)
        {
            foreach (var item in element.EnumerateArray())
            {
                RejectDuplicateProperties(item);
            }
        }
    }

    private static long ReadInteger(ref Utf8JsonReader reader)
    {
        if (reader.TokenType == JsonTokenType.Number && reader.TryGetInt64(out var integer))
        {
            return integer;
        }

        if (reader.TokenType == JsonTokenType.Number && reader.TryGetDecimal(out var number) &&
            number == decimal.Truncate(number) && number >= long.MinValue && number <= long.MaxValue)
        {
            return (long)number;
        }

        throw new JsonException("Expected an exact, in-range integer.");
    }

    private sealed class ExactInt32Converter : JsonConverter<int>
    {
        public override int Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
        {
            var value = ReadInteger(ref reader);
            return value is >= int.MinValue and <= int.MaxValue ? (int)value : throw new JsonException("Integer is out of range.");
        }

        public override void Write(Utf8JsonWriter writer, int value, JsonSerializerOptions options) => writer.WriteNumberValue(value);
    }

    private sealed class ExactInt64Converter : JsonConverter<long>
    {
        public override long Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options) => ReadInteger(ref reader);
        public override void Write(Utf8JsonWriter writer, long value, JsonSerializerOptions options) => writer.WriteNumberValue(value);
    }

    private sealed class FiniteDoubleConverter : JsonConverter<double>
    {
        public override double Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options) =>
            reader.TokenType == JsonTokenType.Number && reader.TryGetDouble(out var value) && double.IsFinite(value)
                ? value : throw new JsonException("Expected a finite number.");

        public override void Write(Utf8JsonWriter writer, double value, JsonSerializerOptions options)
        {
            if (!double.IsFinite(value))
            {
                throw new JsonException("Expected a finite number.");
            }

            writer.WriteNumberValue(value);
        }
    }
}
