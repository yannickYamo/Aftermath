# Evidence behind the design

## Prior work

The [Gemini Multimodal AI Agent in Awesome LLM Apps](https://github.com/Shubhamsaboo/awesome-llm-apps/tree/main/starter_ai_agents/multimodal_ai_agent) was the initial inspiration. Its [README](https://github.com/Shubhamsaboo/awesome-llm-apps/blob/main/starter_ai_agents/multimodal_ai_agent/README.md) describes answering questions about uploaded footage through video analysis, Gemini and web search. Aftermath carries that investigation into a controlled experiment. A visitor can ask what changed, locate the first difference and remove one disturbance. The simulator recomputes feedback and the checks below determine what the evidence supports. Microduck, Microduck RL and MuJoCo supply the engineering foundation.

## Robotics

- [Microduck simulator](https://huggingface.co/spaces/pollen-robotics/microduck-simulator/blob/main/README.md) demonstrates browser MuJoCo, ONNX at 50 Hz and a separate Three.js rig. Reuse the architecture after verifying assets. The observed tree revision was a0d6bdc. Resolve the complete hash before import.
- [Native simulation](https://github.com/pollen-robotics/microduck/blob/73e7e31dc125d616ba00f10799683a1272535f7b/docs/design/simulation.md) and [policy inference](https://github.com/pollen-robotics/microduck_rl/blob/1e79c29c97d8b38aee9eefde77a545860ba7658e/scripts/infer_policy.py) are reference revisions for contract tests. [Contact mixing](https://mujoco.readthedocs.io/en/stable/modeling.html#contact-parameters) can defeat a change applied only to the floor.
- [PPO](https://arxiv.org/abs/1707.06347) clips the objective. Enforce control bounds separately. Use a three-weight search for a first bounded speed supervisor. [RMA](https://arxiv.org/abs/2107.04034) motivates history of deployable signals, excluding privileged ground truth.
- [Dynamics randomization](https://arxiv.org/abs/1710.06537) motivates matched variation. [Visual randomization](https://arxiv.org/abs/1703.06907) can wait until perception influences control. [Statistical Precipice](https://arxiv.org/abs/2108.13264) motivates paired uncertainty and explicit training-seed limitations.
- [RoboLab](https://github.com/NVlabs/RoboLab), [ViFailback](https://huggingface.co/datasets/sii-rhos-ai/ViFailback-Dataset) and [SIMPLER](https://arxiv.org/abs/2405.05941) motivate independent failure labels and later comparisons of policy ranking on hardware. None validate this biped.
- Defer Gymnasium and Stable-Baselines3 until a higher-dimensional supervisor needs them. JSON traces cover six and twelve seconds. Rerun, MCAP and LeRobot become useful for multimodal logs. SVG supports the synchronized signals and local exports.

Review depth varied. RMA and Statistical Precipice were reviewed through abstracts. Runtime and asset provenance are tracked in THIRD_PARTY_NOTICES.md.

## Updated feasibility findings

[Native simulation notes](https://github.com/pollen-robotics/microduck/blob/73e7e31dc125d616ba00f10799683a1272535f7b/docs/design/simulation.md) identify backlash as necessary for VelStand. Use the pinned RL scene with its included all-collisions backlash robot. [VelStand training notes](https://github.com/pollen-robotics/microduck_rl/blob/develop/docs/velstand_policy.md) flag command delay sensitivity. An exploratory zero-delay, 0.12 m/s trial moved only 0.011 m. The final setup uses four substeps of delay and a 0.20 m/s command. Both inputs changed, so these observations do not isolate a delay effect.

Use the local JS implementation for this exact frozen network until independent ONNX evaluation is available. Browser and native CPU runs should be compared on identical observations before using either as a trajectory reference.
