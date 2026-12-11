# Authoring and reviewing instructor motion

Stillform teaches the route into a pose as well as the hold. The user is a yoga teacher and reviews the demonstrations. During the Thread the Needle review, the teacher liked the finishing wrist placement and identified two separate issues in the waist and the moving hand. Preserve accepted landmarks while revising the phase that drew feedback. Version 7 was published for review. Instructor acceptance of the revised movement is still open.

## Author a movement

Start from a shared position such as tabletop or kneeling. For each phase, identify what stays planted, what slides, when weight transfers, and which surface makes contact next. A hand target includes wrist location, finger direction, and palm orientation. An elbow bend hint controls the plane of the arm. A lesson that teaches elbow contact also needs the elbow's mat location. This lets a new pose reuse an existing route while specifying the details that matter for instruction.

The Grab3D teacher follows authored targets during lessons. The guide's optional Rapier simulation lets a reviewer explore balance. Simulated segments can deviate from their targets, so inspect authored playback when diagnosing what a student sees. Pose definitions and shared routes live in [poses.js](../stillform-yoga-studio/src/poses.js), playback timing in [motion.js](../stillform-yoga-studio/src/motion.js), and the mapping from targets to visible bones in [teacher.js](../stillform-yoga-studio/src/teacher.js).

## Thread the Needle as a worked example

- **Support and release.** Anchor the supporting right palm and knees through entry and return. Lift the left hand enough to turn, guide the elbow as the arm crosses, and settle the shoulder and side of the head. Check contact on the rendered skin. A joint center sits inside the body, so its height alone cannot establish skin-to-mat contact.
- **Hand rotation.** Interpolating the two endpoint orientations produced a smooth numeric curve but bent the hand over 140° relative to the forearm mid-entry. Coordinate elbow direction, finger heading, and thumb-side-up rotation through the unloaded phase. The regression test samples 211 points through the entry and bounds the angle between elbow-to-wrist and wrist-to-hand-tip vectors at 75°. That is a guardrail for this clip and rig. The accepted finishing wrist target and palm orientation have their own assertions.
- **Waist deformation.** Inspect both skeletal motion and vertex weights. Pivot the pelvis about the hip sockets, let the lower back follow it, and distribute the twist across the upper spine and clavicles. In the Grab3D mesh, thigh weights extended into the waistband and pulled it down as the hips flexed. Shifting those upper influences gradually to the pelvis improved the silhouette. When changing shared weights, also inspect tabletop and other poses that bend the hips.
- **Small joints.** Grab3D has three spine bones and two clavicles, but no finger bones. The thumb–index study uses the mesh's IndexToThumb blend shape for a repeatable gesture. A broader vocabulary of independently moving fingers would call for articulated, weighted finger chains. Record rig changes in the [asset notes](../stillform-yoga-studio/models/ASSET-LICENSE.txt).

## Verify a revision

From the repository root, run the following commands.

    node --test stillform-yoga-studio/tests/instructor-motion.mjs
    python -m http.server 3000 --directory stillform-yoga-studio

Open the local studio, select Thread the Needle, and use **Replay transition** to watch the return and re-entry. Inspect the oblique, front, and side views. An arm can hide the moving wrist from one angle. Sample intermediate frames around unloading, palm rotation, and first contact. Compare the waist silhouette and hand orientation with the previous revision from the same camera. The [motion tests](../stillform-yoga-studio/tests/instructor-motion.mjs) check target geometry and routing. Rendered inspection catches surface pinching and clipping. The teacher judges whether the sequence communicates the intended cue.

GitHub source and the [published review site](https://stillform-yoga-studio.ecranston116442.chatgpt.site) have separate release histories. When asked to publish, deploy to the existing Stillform Site and verify its returned version and live URL. When asked to push, verify the Git remote branch contains the intended commit.
