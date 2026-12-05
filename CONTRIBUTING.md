# Contributing to WitchRider

Use GitHub Issues for bugs and feature proposals. For a bug, include the browser version, control mode, steps, and expected and actual behavior. Use the [security policy](SECURITY.md) for vulnerabilities.

- Read the [project constitution](.specify/memory/constitution.md), [MVP specification](specs/001-witchrider-mvp/spec.md), and [task list](specs/001-witchrider-mvp/tasks.md).
- For scope changes, update the spec, then the plan and affected contracts, then the tasks before changing code. In your pull request, reference the relevant task or requirement.
- Write the story's tests first and confirm they fail before implementation. Run the relevant checks in the [quickstart](specs/001-witchrider-mvp/quickstart.md), and record automated and hardware results separately.
- Use synthetic camera inputs for tests. Keep webcam frames, landmarks, calibration data, and credentials out of issues, pull requests, and fixtures.
- Record licenses for any third-party assets you add.

Follow the [code of conduct](CODE_OF_CONDUCT.md) in issues, reviews, and other project discussions.
