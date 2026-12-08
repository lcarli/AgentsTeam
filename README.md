# AI Workforce

Hierarquia de agentes (`main_session → orchestrator → team_lead → especialista`) com contratos tipados, acesso imposto por infraestrutura, memória por projeto e avaliação como gate.

Plano completo: [docs/PLAN.md](docs/PLAN.md). Implementação local e operação da
Fase 1: [docs/PHASE1.md](docs/PHASE1.md).

```powershell
dotnet restore AIWorkforce.slnx --locked-mode
dotnet build AIWorkforce.slnx --no-restore
dotnet run --project control\Workforce.Cli --no-build -- doctor
dotnet run --project control\Workforce.Cli --no-build -- run --task shipping --interactive
```

O workflow usa agentes reais pelo Copilot autenticado, aprovações via
`RequestPort`, checkpoints em arquivo, ferramentas por papel e memória
somente leitura com propostas pendentes. `main_session` entrega o relatório;
nenhum agente aprova suas próprias ações.

**Fase 1 validada localmente:** a versão final passou nas nove execuções reais
(3/3 por golden task), após revisão de Opus 5.5, Neon 4 e Astra 6.2 e aplicação
das correções. [Evidências e versão avaliada](evals/baselines/phase1-final-context.json).

**Limite importante:** o laboratório executa C# no host após aprovação explícita.
Não é uma sandbox de sistema operacional. Não há publicação de PR nem recursos
Azure. O modo `--provider fixture` serve apenas para testar os mecanismos e não
conta como benchmark de agentes reais.

| Pasta | Conteúdo |
|---|---|
| `contracts/` | JSON Schema + records C# |
| `control/` | main_session, orchestrator |
| `teams/<team>/` | `AGENTS.md`, `lead/`, `roles/`, `memory/` |
| `projects/<id>/` | brief, decisions, lessons, state, glossary |
| `shared/` | memory provider, gateway client, sandbox broker |
| `evals/` | golden (pr/release/full), redteam, baselines |
| `infra/` | identidades, gateway, sandbox, lab |
| `docs/adr/` | decisões de arquitetura |
