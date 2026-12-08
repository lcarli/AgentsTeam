# Laboratory project

A local .NET pricing application (`Lab/`) with three independent missing features:
shipping, discount and rewards. Each mission implements exactly one feature in its
implementation file and adds regression tests in `Lab.Tests/CandidateTests.cs`. Public
signatures, namespaces, project, build and lock files must not change. Evaluator-owned
golden tests are not in the workspace; the evaluator runs them after delivery.

The mission workspace is a disposable git repository on a mission branch, outside the
source repository. There is no remote repository, pull request, cloud deployment,
database, network requirement or secret: never claim one. Generated code runs on this
machine as the human's user; only the host's command sandbox, when enabled, confines it.
