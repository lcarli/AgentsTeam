# AI Workforce

Um time de agentes para o GitHub Copilot, escrito só em Markdown
(`.github/agents/*.agent.md`). Você conversa apenas com o `main-session`; ele delega ao
`orchestrator`, que planeja e distribui o trabalho entre os times e os serviços
compartilhados. Plano: [docs/PLAN.md](docs/PLAN.md). Decisões: [docs/adr/](docs/adr/).

## A hierarquia

```
main-session          fala com você; nunca escreve nem roda comandos
└── orchestrator      planeja pedidos em briefs, roteia, devolve um resultado
    ├── project-analyzer   serviço: analisa projetos existentes (só leitura)
    ├── memory-keeper      serviço: único que grava memória, só o que você aprovou
    └── dev-lead           conduz o time de desenvolvimento
        ├── dev-backend-engineer    implementa e compila
        ├── dev-qa-engineer         escreve e roda testes; aponta defeitos
        ├── dev-security-reviewer   revisão de segurança, só leitura
        └── dev-docs-maintainer     atualiza a documentação e propõe memória
```

O `dev-lead` roda backend → QA → segurança, com no máximo uma rodada de correção
encaminhada ao dono de cada problema, e termina com a documentação. Os leads também podem
consultar o `project-analyzer`.

## Como funciona

1. Abra o Copilot na pasta do projeto e escolha o `main-session` (`/agent main-session` ou
   `copilot --agent main-session`).
2. Projeto sem memória: o `main-session` pergunta se é código existente (o
   `project-analyzer` analisa) ou projeto novo (ele entrevista você). Você aprova o brief do
   projeto, e o `memory-keeper` cria `.workforce/memory/` no projeto e apenas os arquivos
   com entradas aprovadas. Um `brief.md` contendo só o título ainda não conta como memória.
3. Você diz o que quer. O `orchestrator` transforma o pedido em briefs de trabalho
   (arquivos separados em implementação, testes e documentação, comandos de build e teste,
   critérios de aceite). Você aprova cada um com `approve <id>`; só então as permissões
   são preenchidas. Briefs dependentes só rodam se os anteriores terminarem com `done`.
4. O time executa e o `main-session` relata o que foi checado por comandos, o que são só
   afirmações dos agentes e o que não foi verificado. Os registros de comandos são
   fornecidos pelos próprios agentes. As mudanças ficam em disco, sem commit e sem
   rollback automático. Propostas de memória só são gravadas depois da sua aprovação.

A memória de cada projeto fica nele mesmo, em `.workforce/memory/`: `brief.md`,
`decisions.md` (só acréscimo), `lessons.md`, `state.md` e `glossary.md`.

## Usar em outro projeto

- Agora: na pasta do projeto, rode `copilot --add-dir F:\repos\AgentsTeam --agent
  main-session` (o `--add-dir` carrega os agentes deste repositório).
- Depois: copie `.github/agents/*.agent.md` para `~/.copilot/agents/` e eles valem em
  qualquer sessão.

## Limites atuais

- Só existe o time de desenvolvimento; segurança e arquitetura virão depois.
- Os comandos rodam na sua máquina, com o seu usuário. As restrições de cada papel estão
  nas instruções; ainda não são impostas pela infraestrutura.
- A delegação tem três níveis abaixo do `main-session`; o limite de profundidade de
  subagentes do Copilot (`subagents.maxDepth`) não está documentado e precisa ser
  confirmado na primeira missão real.
- Nenhuma missão real rodou ainda com estes agentes.
