# Wishsmith AI — Mistake Museum Encyclopedia

> Auto-generated from live regression cases in `mistake-museum/`. Open `CATALOG.html` in any browser for interactive offline search and filtering.

- **Total Live Checks Cataloged:** **200**
- **Known Failure Traps:** 128 (47 deterministic auto-fixable)
- **Known-Good False-Positive Guards:** 31
- **Live Auto-Fix & End-to-End Proofs:** 41
- **Engines Covered:** Godot 4 (113) · HTML5 / WebGL (45) · Unity Offline (26) · GLB Pantry (11) · Recipe Schema (5)

## Known Failure Traps

| ID | Engine | Expected Code | Tier | Auto-Fix | Title |
|---|---|---|---|---|---|
| `MM-001_floating_prop` | Godot 4 | `FC-FLOAT-01` | static | Yes | MeshInstance3D prop floats 2m above ground_y |
| `MM-002_sunk_camera_underground` | Godot 4 | `FC-CAM-01` | static | Yes | Camera3D placed underground below ground_y |
| `MM-003_missing_collision_shape` | Godot 4 | `FC-PHYS-01` | static | Yes | StaticBody3D wall has no CollisionShape3D child |
| `MM-004_zero_scale_transform` | Godot 4 | `FC-SCALE-01` | static | Yes | MeshInstance3D has degenerate zero scale in Transform3D |
| `MM-005_godot3_hallucinated_syntax` | Godot 4 | `FC-GD-01` | static | Yes | GDScript uses deprecated Godot 3 extends Spatial and export var |
| `MM-006_broken_res_path` | Godot 4 | `FC-RES-01` | static | No | Scene references missing res:// script path |
| `MM-007_unsafe_recipe_code_injection` | Recipe Schema | `RC-NC-01` | static | No | Recipe injects forbidden script/res:// code reference |
| `MM-008_player_falls_through_void` | Godot 4 | `FC-RT-FALL` | godot-rt | No | Visual floor without StaticBody3D collider lets CharacterBody3D fall into void at runtime |
| `MM-009_floating_above_table` | Godot 4 | `FC-RT-FLOAT` | godot-rt | Yes | Lamp hovering 0.55m above desk triggers FC-RT-FLOAT with snap_delta_y=-0.55 |
| `MM-010_blown_out_plaza` | Godot 4 | `FC-VIS-BLOWOUT` | visual | No | Overexposed pure-white viewport triggers FC-VIS-BLOWOUT |
| `MM-011_flat_grey_shader` | Godot 4 | `FC-VIS-FLAT` | visual | No | Flat unshaded grey silhouette viewport triggers FC-VIS-FLAT |
| `MM-012_trapped_player` | Godot 4 | `FC-RT-STUCK` | godot-rt | No | CharacterBody3D boxed inside tight walls at spawn triggers FC-RT-STUCK under real input bot |
| `MM-013_overlapping_hud_labels` | Godot 4 | `FC-RT-HUD-OVERLAP` | godot-rt | No | Two visible HUD labels colliding in Rect2 triggers FC-RT-HUD-OVERLAP |
| `MM-014_collision_mask_mismatch` | Godot 4 | `FC-MASK-01` | static | Yes | CharacterBody3D collision_mask=2 shares no bits with StaticBody3D collision_layer=1 (FC-MASK-01) |
| `MM-015_concave_dynamic_shape` | Godot 4 | `FC-SHAPE-01` | static | No | RigidBody3D using ConcavePolygonShape3D triggers FC-SHAPE-01 |
| `MM-016_jolt_area_static_mismatch` | Godot 4 | `FC-JOLT-01` | static | No | Jolt Physics active with Area3D overlapping StaticBody3D while areas_detect_static_bodies is off (FC-JOLT-01) |
| `MM-017_sunk_crate_in_floor` | Godot 4 | `FC-RT-SUNK` | godot-rt | No | StaticBody3D crate sunk 0.45m below floor surface triggers FC-RT-SUNK at runtime |
| `MM-018_off_pivot_glb_pantry` | GLB Pantry | `FC-FLOAT-01` | static | No | Pantry GLB with off-pivot minY=0.75 and no pivot_y_offset triggers FC-FLOAT-01 |
| `MM-019_area_trigger_mask_mismatch` | Godot 4 | `FC-MASK-01` | static | Yes | Area3D trigger mask=4 shares no bits with Player layer=1 (FC-MASK-01) |
| `MM-020_godot3_move_and_slide_args` | Godot 4 | `FC-GD-01` | static | Yes | Godot 3 move_and_slide(velocity, Vector3.UP) two-argument call triggers FC-GD-01 |
| `MM-021_variant_inference_parse_error` | Godot 4 | `FC-RT-ERR` | godot-rt | No | GDScript := Variant inference on JSON.parse_string fails strict Godot 4.4 parser (FC-RT-ERR) |
| `MM-022_missing_main_scene_target` | Godot 4 | `FC-RES-01` | static | No | project.godot run/main_scene points to nonexistent scene file (FC-RES-01) |
| `MM-023_null_node_runtime_crash` | Godot 4 | `FC-RT-ERR` | godot-rt | No | Dereferencing missing child node in _ready throws runtime SCRIPT ERROR (FC-RT-ERR) |
| `MM-024_missing_move_and_slide_stuck` | Godot 4 | `FC-RT-STUCK` | godot-rt | No | CharacterBody3D computes velocity from Input but forgets move_and_slide() (FC-RT-STUCK) |
| `MM-025_broken_interact_handler` | Godot 4 | `FC-RT-INTERACT` | godot-rt | No | Player walks to Station_broken and presses interact but no modal opens (FC-RT-INTERACT) |
| `MM-026_clipped_hud_button` | Godot 4 | `FC-RT-HUD-CLIP` | visual | No | Visible HUD Button extends past 1280px right viewport edge triggering FC-RT-HUD-CLIP |
| `MM-027_negative_scale_inverted_normal` | Godot 4 | `FC-SCALE-01` | static | No | MeshInstance3D with negative scale (-1, 1, 1) flips face normals (FC-SCALE-01) |
| `MM-028_onready_godot3_syntax` | Godot 4 | `FC-GD-01` | static | Yes | Godot 3 onready var annotation instead of @onready var triggers FC-GD-01 |
| `MM-029_forward_plus_shader_compat` | Godot 4 | `FC-SHADER-01` | static | No | Shader using hint_normal_roughness_texture in gl_compatibility project triggers FC-SHADER-01 |
| `MM-030_thread_breaks_web_export` | HTML5 / WebGL | `FC-WEB-01` | static | No | Script spawning Thread.new() while Web preset has variant/thread_support=false triggers FC-WEB-01 |
| `MM-031_oversized_glb_tri_budget` | GLB Pantry | `FC-ASSET-01` | static | No | Pantry GLB with 4000 triangles exceeds 2500-tri WebGL2 budget (FC-ASSET-01) |
| `MM-032_unlicensed_pantry_asset` | GLB Pantry | `FC-ASSET-01` | static | No | Pantry manifest declaring CC-BY-NC-4.0 violates strict CC0-1.0 pantry gate (FC-ASSET-01) |
| `MM-033_os_execute_security_block` | Godot 4 | `FC-GD-02` | static | No | Script calling OS.execute is blocked by static security check (FC-GD-02) |
| `MM-034_kid_safety_banned_word` | Recipe Schema | `RC-KS-01` | static | No | Recipe text containing violence keyword triggers RC-KS-01 kid-safety gate |
| `MM-035_http_telemetry_in_kids_portal` | HTML5 / WebGL | `FC-PRIV-01` | static | No | Kids portal script instantiating HTTPRequest triggers COPPA zero-tracking gate (FC-PRIV-01) |
| `MM-036_no_camera_in_project` | Godot 4 | `FC-CAM-01` | static | No | 3D project containing zero Camera3D nodes renders nothing at launch (FC-CAM-01) |
| `MM-037_missing_project_godot` | Godot 4 | `FC-PROJ-01` | static | No | Project directory missing project.godot manifest triggers FC-PROJ-01 |
| `MM-038_godot3_config_version_4` | Godot 4 | `FC-PROJ-01` | static | No | Godot 3 project.godot with config_version=4 triggers FC-PROJ-01 |
| `MM-039_invalid_baked_recipe_json` | Godot 4 | `FC-ASSET-01` | static | No | Corrupted JSON in data/recipe_baked.json triggers FC-ASSET-01 |
| `MM-040_godot3_export_var_syntax` | Godot 4 | `FC-GD-01` | static | Yes | Godot 3 export var declaration instead of @export var triggers FC-GD-01 |
| `MM-041_godot3_rigidbody_base_class` | Godot 4 | `FC-GD-01` | static | Yes | Godot 3 extends RigidBody base class instead of RigidBody3D triggers FC-GD-01 |
| `MM-042_godot3_kinematicbody2d_base` | Godot 4 | `FC-GD-01` | static | Yes | Godot 3 extends KinematicBody2D base class instead of CharacterBody2D triggers FC-GD-01 |
| `MM-043_missing_script_res_preload` | Godot 4 | `FC-RES-01` | static | No | GDScript preload("res://scripts/ghost_helper.gd") missing on disk triggers FC-RES-01 |
| `MM-044_zero_size_collision_box` | Godot 4 | `FC-SCALE-01` | static | No | CollisionShape3D with degenerate zero-thickness BoxShape3D size=(1,0,1) triggers FC-SCALE-01 |
| `MM-045_concave_character_shape` | Godot 4 | `FC-SHAPE-01` | static | No | CharacterBody3D using ConcavePolygonShape3D triggers FC-SHAPE-01 |
| `MM-046_fog_shader_in_gl_compat` | Godot 4 | `FC-SHADER-01` | static | No | Volumetric shader_type fog in gl_compatibility project triggers FC-SHADER-01 |
| `MM-047_unembedded_glb_texture_uri` | GLB Pantry | `FC-ASSET-01` | static | No | Pantry GLB referencing unembedded external Textures/colormap.png URI triggers FC-ASSET-01 |
| `MM-048_corrupt_glb_header` | GLB Pantry | `FC-ASSET-01` | static | No | Non-glTF garbage binary masquerading as pantry .glb triggers FC-ASSET-01 |
| `MM-049_recipe_path_traversal` | Recipe Schema | `RC-NC-01` | static | No | Recipe custom_assets path containing ../ parent traversal triggers RC-NC-01 |
| `MM-050_recipe_invalid_kit_kind` | Recipe Schema | `RC-KIT-01` | static | No | wishsmith.recipe/2 specifying unsupported technique_kit.kind triggers RC-KIT-01 |
| `MM-051_baked_landmark_floating` | Godot 4 | `FC-FLOAT-01` | static | Yes | Baked recipe_baked.json landmark spawned at y=3.5 above ground_y=0 triggers FC-FLOAT-01 |
| `MM-052_negative_transform3d_det` | Godot 4 | `FC-SCALE-01` | static | Yes | MeshInstance3D with negative-determinant Transform3D (-1,0,0...) flips normals (FC-SCALE-01) |
| `MM-053_area3d_zero_collision_mask` | Godot 4 | `FC-MASK-01` | static | Yes | Area3D trigger with collision_mask=0 can never detect any body (FC-MASK-01) |
| `MM-054_pitch_black_unlit_scene` | Godot 4 | `FC-VIS-BLOWOUT` | visual | No | Pitch-black scene with zero ambient or directional lighting triggers FC-VIS-BLOWOUT dark screen check |
| `MM-055_external_analytics_in_kids_portal` | HTML5 / WebGL | `FC-PRIV-01` | static | No | Kids portal script referencing google-analytics telemetry triggers COPPA gate (FC-PRIV-01) |
| `MM-056_bridge_kit_invalid_material` | Recipe Schema | `RC-KIT-01` | static | No | wishsmith.recipe/2 bridge_engineer span references unknown material ID |
| `MM-057_dangling_uid_main_scene` | Godot 4 | `FC-RES-01` | static | No | Godot 4.4 run/main_scene references nonexistent uid:// target (FC-RES-01) |
| `MM-058_hallucinated_tscn_format_4` | Godot 4 | `FC-PROJ-01` | static | Yes | LLM-harvested bug: AI hallucinates [gd_scene format=4] when upgrading to Godot 4 (Godot 4 requires format=3) (FC-PROJ-01) |
| `MM-059_characterbody_redefines_velocity` | Godot 4 | `FC-GD-01` | static | Yes | LLM-harvested bug: AI redeclares var velocity inside extends CharacterBody3D (parse error in Godot 4) (FC-GD-01) |
| `MM-060_removed_move_and_slide_with_snap` | Godot 4 | `FC-GD-01` | static | Yes | LLM-harvested bug: AI calls removed Godot 3 move_and_slide_with_snap() in Godot 4 CharacterBody3D (FC-GD-01) |
| `MM-061_single_arg_move_and_slide` | Godot 4 | `FC-GD-01` | static | Yes | LLM-harvested bug: AI calls 1-argument move_and_slide(vel) in Godot 4 where 0 args are required (FC-GD-01) |
| `MM-062_godot3_button_left_constant` | Godot 4 | `FC-GD-01` | static | Yes | LLM-harvested bug: AI uses Godot 3 BUTTON_LEFT constant instead of Godot 4 MOUSE_BUTTON_LEFT (FC-GD-01) |
| `MM-063_godot4_fileaccess_new_abstract` | Godot 4 | `FC-GD-01` | static | No | Real OSS bug: FileAccess.new() fails in Godot 4 because FileAccess is abstract (use FileAccess.open) |
| `MM-064_unquoted_tscn_node_and_root_parent` | Godot 4 | `FC-PROJ-01` | static | Yes | 32B LLM-harvested bug: unquoted [node name=Main type=Node3D], parent=Main instead of parent='.', and type='GDScript' (FC-PROJ-01) |
| `MM-065_inline_resource_constructor_in_tscn` | Godot 4 | `FC-PROJ-01` | static | Yes | 32B LLM-harvested bug: Python-style inline BoxMesh(size=Vector3(...)) constructor inside .tscn property (FC-PROJ-01) |
| `MM-066_node_type_in_subresource` | Godot 4 | `FC-PROJ-01` | static | No | 22B LLM-harvested bug: Node class StaticBody3D declared as [sub_resource type='StaticBody3D'] in .tscn (FC-PROJ-01) |
| `MM-067_godot3_pool_array_and_cpp_comment_tscn` | Godot 4 | `FC-PROJ-01` | static | No | 22B LLM-harvested bug: Godot 3 PoolVector3Array and C++ '//' trailing comments inside .tscn (FC-PROJ-01) |
| `MM-068_subresource_brace_and_after_node` | Godot 4 | `FC-PROJ-01` | static | Yes | 22B LLM-harvested bug: SubResource{ id: 1 } brace syntax and [sub_resource] declared after [node] in .tscn (FC-PROJ-01) |
| `MM-069_hallucinated_tscn_root_and_inline_header_props` | Godot 4 | `FC-PROJ-01` | static | Yes | 8B/16B LLM-harvested bug: hallucinated [gd_scene_root] section and position=(...) placed inside [node ...] header brackets (FC-PROJ-01) |
| `MM-070_boxshape3d_godot3_extents` | Godot 4 | `FC-PROJ-01` | static | Yes | Godot 3 BoxShape3D extents = Vector3(...) removed in Godot 4 (must use size = 2 * extents) (FC-PROJ-01) |
| `MM-071_tscn_unquoted_subresource_ref` | Godot 4 | `FC-PROJ-01` | static | Yes | 14B/32B LLM-harvested bug: unquoted SubResource( 1 ) integer ref in format=3 .tscn (FC-PROJ-01) |
| `MM-072_tscn_dangling_mesh_and_shape_refs` | Godot 4 | `FC-PHYS-01` | static | Yes | 14B/22B/32B LLM-harvested bug: mesh references missing ext_resource box.tres / Script and shape references dangling SubResource (FC-PHYS-01) |
| `MM-073_project_godot_yaml_syntax` | Godot 4 | `FC-PROJ-01` | static | Yes | 8B/16B LLM-harvested bug: YAML-style config_version: 5 and [config] header in project.godot (FC-PROJ-01) |
| `MM-074_draco_glb_godot4_unsupported` | GLB Pantry | `FC-ASSET-01` | static | No | Godot 4.4 rejects GLB assets requiring KHR_draco_mesh_compression or KHR_mesh_quantization (FC-ASSET-01) |
| `MM-075_tscn_toml_bare_node_blocks` | Godot 4 | `FC-PROJ-01` | static | Yes | 24B LLM-harvested bug: TOML-style bare [node] blocks and [general] config_version in project.godot (FC-PROJ-01) |
| `MM-076_tscn_class_section_headers_and_children_prop` | Godot 4 | `FC-PROJ-01` | static | Yes | 14B LLM-harvested bug: Node class used as .tscn section header [Camera3D name=...] with children=[] (FC-PROJ-01) |
| `MM-077_tscn_node_subresource_and_mesh_as_shape` | Godot 4 | `FC-PROJ-01` | static | Yes | 30B/32B LLM-harvested bug: Node class as [sub_resource] and PlaneMesh assigned to CollisionShape3D.shape (FC-PROJ-01) |
| `MM-078_missing_camera3d_in_scene` | Godot 4 | `FC-CAM-01` | static | Yes | 14B/24B LLM-harvested bug: 3D Godot 4 scene missing any Camera3D (FC-CAM-01) |
| `MM-079_glb_ext_texture_webp_missing_source` | GLB Pantry | `FC-GLB-WEBP-01` | static | Yes | Blender 4.2+/5.2+ EXT_texture_webp GLB omits textures[].source causing Godot 4.4 GLTFDocument ERR_PARSE_ERROR (FC-GLB-WEBP-01) |
| `MM-080_godot4_unsafe_animation_play_null` | Godot 4 | `FC-RT-ERR` | godot-rt | Yes | Godot 4 runtime crash calling AnimationPlayer.play on missing node (FC-RT-ERR) |
| `MM-081_web_unresolved_api_fetch_404` | HTML5 / WebGL | `FC-RES-01` | browser | Yes | HTML5 static game firing unguarded fetch('/api/*') causing HTTP 404 caught live via CDP (FC-RES-01) |
| `MM-082_glb_omi_physics_missing_collider` | GLB Pantry | `FC-GLB-OMI-01` | static | Yes | GLB OMI_physics_body omits collider.shape causing Godot 4.4/4.7 empty StaticBody3D (FC-GLB-OMI-01) |
| `MM-083_godot4_inputmap_action_typo` | Godot 4 | `FC-INPUT-01` | static | Yes | Godot 4 script polls undefined InputMap action move_backward when project.godot defines move_back (FC-INPUT-01) |
| `MM-084_godot4_static_glb_cache_leak` | GLB Pantry | `FC-GLB-CACHE-01` | static | Yes | Godot 4 script caches GLTFDocument/GLB nodes in static var without _exit_tree() cleanup (FC-GLB-CACHE-01) |
| `MM-085_godot4_bone_attachment_ready_grounding` | Godot 4 | `FC-RIG-GROUND-01` | static | No | Godot 4 script reads BoneAttachment3D global_position in _ready() before physics tick settle (FC-RIG-GROUND-01) |
| `MM-AST-001_godot_corrupt_png` | Godot 4 | `FC-TEX-01` | static | No | Godot 4 project contains corrupt PNG texture triggering FC-TEX-01 |
| `MM-AST-002_godot_oversized_8k_png` | Godot 4 | `FC-TEX-01` | static | No | Godot 4 project contains oversized 8192x8192 PNG texture triggering FC-TEX-01 |
| `MM-AST-003_godot_corrupt_wav` | Godot 4 | `FC-AUDIO-01` | static | No | Godot 4 project contains corrupt WAV audio triggering FC-AUDIO-01 |
| `MM-AST-004_unity_corrupt_png` | Unity (Offline) | `FC-TEX-01` | static | No | Unity project contains corrupt PNG texture triggering FC-TEX-01 |
| `MM-AST-005_unity_corrupt_wav` | Unity (Offline) | `FC-AUDIO-01` | static | No | Unity project contains corrupt WAV audio triggering FC-AUDIO-01 |
| `MM-AST-007_jpeg_disguised_as_png` | Unity (Offline) | `FC-TEX-01` | static | No | JPEG bytes saved with .png filename extension caught by universal PNG magic header check (FC-TEX-01) |
| `MM-UNI-001_missing_mono_script_guid` | Unity (Offline) | `FC-UNI-GUID-01` | static | No | Unity scene MonoBehaviour referencing nonexistent .meta GUID triggers FC-UNI-GUID-01 |
| `MM-UNI-002_zero_local_scale` | Unity (Offline) | `FC-UNI-SCALE-01` | static | Yes | Unity Transform with m_LocalScale {x: 0, y: 1, z: 1} triggers FC-UNI-SCALE-01 |
| `MM-UNI-003_negative_local_scale` | Unity (Offline) | `FC-UNI-SCALE-01` | static | Yes | Unity Transform with negative scale determinant {x: -1, y: 1, z: 1} triggers FC-UNI-SCALE-01 |
| `MM-UNI-004_camera_underground` | Unity (Offline) | `FC-UNI-CAM-01` | static | Yes | Unity Main Camera placed below ground at y=-3.2 triggers FC-UNI-CAM-01 |
| `MM-UNI-005_missing_camera_in_scene` | Unity (Offline) | `FC-UNI-CAM-01` | static | No | Unity scene with zero Camera components triggers FC-UNI-CAM-01 |
| `MM-UNI-006_dynamic_rb_nonconvex_meshcollider` | Unity (Offline) | `FC-UNI-PHYS-01` | static | Yes | Unity dynamic Rigidbody paired with non-convex MeshCollider (m_Convex: 0) triggers FC-UNI-PHYS-01 |
| `MM-UNI-007_legacy_application_loadlevel` | Unity (Offline) | `FC-UNI-CS-01` | static | Yes | Unity C# script calling removed Application.LoadLevel() triggers FC-UNI-CS-01 |
| `MM-UNI-008_legacy_rigidbody_velocity` | Unity (Offline) | `FC-UNI-CS-01` | static | No | Unity C# script using removed rigidbody.velocity property triggers FC-UNI-CS-01 |
| `MM-UNI-009_process_start_security_block` | Unity (Offline) | `FC-GD-02` | static | No | Unity C# script calling Process.Start() is blocked by FC-GD-02 security gate |
| `MM-UNI-010_floating_mesh_renderer` | Unity (Offline) | `FC-UNI-FLOAT-01` | static | No | Unity MeshRenderer prop floating at y=5.5 above ground triggers FC-UNI-FLOAT-01 |
| `MM-UNI-011_coppa_unity_analytics` | HTML5 / WebGL | `FC-PRIV-01` | static | No | Kid-safe Unity project embeds UnityAnalytics telemetry call triggering FC-PRIV-01 |
| `MM-UNI-012_legacy_gameobject_active` | Unity (Offline) | `FC-UNI-CS-01` | static | No | Unity C# script uses removed legacy gameObject.active = false API (FC-UNI-CS-01) |
| `MM-UNI-013_hallucinated_camera_class_id` | Unity (Offline) | `FC-UNI-CAM-01` | static | No | LLM-harvested bug: AI hallucinates Unity Camera with wrong classID !u!15 and missing m_GameObject (FC-UNI-CAM-01) |
| `MM-WEB-001_js_syntax_error` | HTML5 / WebGL | `FC-WEB-SYNTAX` | static | No | HTML5 game script with broken JS syntax triggers FC-WEB-SYNTAX |
| `MM-WEB-002_missing_script_src` | HTML5 / WebGL | `FC-RES-01` | static | No | HTML5 index.html references missing local script ./missing_engine.js (FC-RES-01) |
| `MM-WEB-003_missing_canvas_element` | HTML5 / WebGL | `FC-WEB-CANVAS` | static | No | HTML5 game defines neither <canvas> nor dynamic Canvas/WebGL renderer (FC-WEB-CANVAS) |
| `MM-WEB-004_eval_security_block` | HTML5 / WebGL | `FC-GD-02` | static | No | HTML5 game calling dynamic eval() is blocked by FC-GD-02 security gate |
| `MM-WEB-005_coppa_analytics_script` | HTML5 / WebGL | `FC-PRIV-01` | static | No | Kid-safe HTML5 game loading google-analytics script triggers COPPA gate (FC-PRIV-01) |
| `MM-WEB-006_missing_fetch_asset` | HTML5 / WebGL | `FC-RES-01` | static | No | HTML5 game fetch("./assets/missing_level.json") missing on disk triggers FC-RES-01 |
| `MM-WEB-007_runtime_uncaught_exception` | HTML5 / WebGL | `FC-RT-ERR` | browser | No | HTML5 game throwing uncaught ReferenceError at runtime caught live via CDP (FC-RT-ERR) |
| `MM-WEB-008_console_error_spam` | HTML5 / WebGL | `FC-RT-ERR` | browser | No | HTML5 game logging console.error at startup caught live via CDP (FC-RT-ERR) |
| `MM-WEB-009_blank_flat_canvas` | HTML5 / WebGL | `FC-VIS-FLAT` | browser | No | HTML5 game rendering a completely flat single-color grey screen triggers FC-VIS-FLAT |
| `MM-WEB-010_pitch_black_canvas` | HTML5 / WebGL | `FC-VIS-BLOWOUT` | browser | No | HTML5 game rendering a pitch-black unlit viewport triggers FC-VIS-BLOWOUT |
| `MM-WEB-011_overlapping_dom_hud` | HTML5 / WebGL | `FC-RT-HUD-OVERLAP` | browser | No | Two visible DOM HUD badges overlapping on screen trigger live FC-RT-HUD-OVERLAP via CDP |
| `MM-WEB-012_frozen_unresponsive_canvas` | HTML5 / WebGL | `FC-RT-STUCK` | browser | No | Interactive HTML5 canvas ignoring all keyboard input with 0 frame diff triggers FC-RT-STUCK |
| `MM-WEB-013_clipped_offscreen_hud` | HTML5 / WebGL | `FC-RT-HUD-CLIP` | browser | Yes | HTML5 fixed HUD positioned offscreen at left:-120px triggers FC-RT-HUD-CLIP (auto-fixable) |
| `MM-WEB-014_zero_sized_canvas` | HTML5 / WebGL | `FC-WEB-CANVAS` | browser | Yes | HTML5 game declares zero-dimension <canvas width="0" height="0"> (auto-fixable) |
| `MM-WEB-015_new_function_injection` | HTML5 / WebGL | `FC-GD-02` | static | No | HTML5 first-party script uses disallowed new Function() dynamic code execution |
| `MM-WEB-016_coppa_sendbeacon_leak` | HTML5 / WebGL | `FC-PRIV-01` | static | No | Kid-safe HTML5 game calls navigator.sendBeacon() telemetry leak |
| `MM-WEB-017_corrupt_json_data` | HTML5 / WebGL | `FC-ASSET-01` | static | No | HTML5 game ships malformed level.json triggering FC-ASSET-01 |
| `MM-WEB-018_broken_css_link` | HTML5 / WebGL | `FC-RES-01` | static | No | HTML5 index.html links to missing local stylesheet missing.css |
| `MM-WEB-019_corrupt_png_texture` | HTML5 / WebGL | `FC-TEX-01` | static | No | HTML5 game includes corrupt/truncated PNG sprite triggering FC-TEX-01 |
| `MM-WEB-020_oversized_4k_web_texture` | HTML5 / WebGL | `FC-TEX-01` | static | No | HTML5 game ships 4096x4096 (16.7 MP) PNG exceeding WebGL 4.19 MP texture budget |
| `MM-WEB-021_corrupt_wav_audio` | HTML5 / WebGL | `FC-AUDIO-01` | static | No | HTML5 game includes corrupt WAV sound file triggering FC-AUDIO-01 |
| `MM-WEB-022_missing_image_onload_deadlock` | HTML5 / WebGL | `FC-RES-01` | browser | No | LLM-harvested bug: HTML5 game waits on img.onload for a nonexistent hallucinated local PNG, deadlocking the render loop on 404 (FC-RES-01) |
| `MM-WEB-023_canvas_requestanimationframe_hallucination` | HTML5 / WebGL | `FC-WEB-SYNTAX` | static | Yes | LLM-harvested bug: AI calls canvas.requestAnimationFrame() instead of window.requestAnimationFrame() (FC-WEB-SYNTAX) |
| `MM-WEB-024_top_level_illegal_return` | HTML5 / WebGL | `FC-WEB-SYNTAX` | static | No | LLM-harvested bug: Top-level return statement passes CommonJS node --check but crashes browsers with SyntaxError: Illegal return statement (FC-WEB-SYNTAX) |

## Known-Good False-Positive Guards (Must Pass With 0 Findings)

| ID | Engine | Tier | Title |
|---|---|---|---|
| `MM-GOOD-01_lamp_on_table` | Godot 4 | godot-rt | Lamp resting cleanly on 0.85m desk passes static XZ support and 5-ray runtime grounding |
| `MM-GOOD-02_sloped_ramp` | Godot 4 | godot-rt | Crate seated flush on a 25-degree sloped ramp passes via RFC-01 slope_allowance |
| `MM-GOOD-03_animated_rig` | Godot 4 | godot-rt | CharacterBody3D with Skeleton3D and AnimationPlayer grounded via CollisionShape3D base passes cleanly |
| `MM-GOOD-04_multi_story_interior` | Godot 4 | godot-rt | Upstairs bed resting cleanly on second-story floor slab at y=3.2m passes static and runtime checks |
| `MM-GOOD-05_bridge_over_canyon` | Godot 4 | godot-rt | Bridge resting on canyon rim ledges with deep void under center ray passes via 5-ray corner hits |
| `MM-GOOD-06_stacked_crates_tower` | Godot 4 | godot-rt | Three stacked StaticBody3D crates resting cleanly on one another pass 5-ray grounding with 0 findings |
| `MM-GOOD-07_floating_cloud_metadata` | Godot 4 | godot-rt | Decorative sky cloud high at y=12 tagged allow_float=true passes with 0 false positives |
| `MM-GOOD-08_clean_gl_compat_shader` | Godot 4 | godot-rt | Valid gl_compatibility water spatial shader passes static and runtime checks with 0 false positives |
| `MM-GOOD-09_custom_bespoke_glb_pantry` | GLB Pantry | static | Bespoke creator starlight_obelisk.glb passes strict CC0 GLB pantry audit with 0 findings |
| `MM-GOOD-10_clean_hud_layout_visual` | Godot 4 | godot-rt | Well-lit colorful 3D scene with non-overlapping anchored HUD passes full visual sanity & HUD Rect2 audit |
| `MM-GOOD-11_godot44_uid_and_spaced_subresource` | Godot 4 | static | Godot 4.4 uid:// main_scene and Godot 4.0-4.2 spaced SubResource( "id" ) syntax pass cleanly |
| `MM-GOOD-12_godot45_tscn_format_4` | Godot 4 | static | Godot 4.5+ project declaring config/features=4.5 with format=4 .tscn scene passes cleanly |
| `MM-GOOD-13_inherited_glb_and_vscode_jsonc` | Godot 4 | static | Zero-FP guard: inherited .glb/.tscn scene using same-named child path + .vscode JSONC comments (154-repo OSS calibration) |
| `MM-GOOD-14_godot_sprite_strip_png` | Godot 4 | static | Zero-FP guard: wide low-megapixel horizontal Godot animation sprite strip 6720x128 (0.86 MP) passes FC-TEX-01 (154-repo OSS calibration) |
| `MM-GOOD-15_godot_tool_addon_and_passive_area3d` | Godot 4 | static | Valid Godot 4 @tool editor addon with OS.execute and passive Area3D (monitoring=false, collision_mask=0) |
| `MM-GOOD-16_dual_physics_glb_and_clean_exit_tree` | Godot 4 | static | Clean Godot 4 project with dual-physics Smart GLB (OMI collider.shape=0), exact InputMap action names, and _exit_tree GLB cache cleanup |
| `MM-GOOD-GLB-01_auto_detected_pantry` | GLB Pantry | static | Universal GLB asset pack with grounded CC0 sculpture passes pantry gate with 0 findings |
| `MM-GOOD-UNI-01_clean_unity_3d_scene` | Unity (Offline) | static | Clean Unity 3D scene with valid .meta GUID, Camera above ground, convex Rigidbody, and modern C# passes with 0 findings |
| `MM-GOOD-UNI-02_kinematic_nonconvex_mesh` | Unity (Offline) | static | Unity kinematic Rigidbody (m_IsKinematic: 1) with non-convex MeshCollider is valid and produces 0 false positives |
| `MM-GOOD-UNI-03_package_guids_and_2d_ortho` | Unity (Offline) | static | Unity 2D scene with official UGUI/TMP/ProBuilder package GUIDs, orthographic camera at y=-0.5, and flipped 2D SpriteRenderer passes cleanly |
| `MM-GOOD-UNI-04_prefab_camera_and_editor_script` | Unity (Offline) | static | Unity scene instantiating Main Camera via PrefabInstance with Editor/ Process.Start tool passes cleanly |
| `MM-GOOD-UNI-05_git_lfs_and_ugui_mask` | Unity (Offline) | static | Unity project with Git LFS pointer PNG/WAV stubs, UGUI Mask GUID, and PixelPerfectCamera passes cleanly |
| `MM-GOOD-UNI-06_unity_tilde_tooling_dir` | Unity (Offline) | static | Zero-FP guard: Unity compiler-ignored tilde directories (DotNet~, Samples~) with offline Process.Start CLI tools pass FC-GD-02 (154-repo OSS calibration) |
| `MM-GOOD-WEB-01_canvas2d_interactive` | HTML5 / WebGL | browser | Interactive HTML5 Canvas2D game responding cleanly to live CDP keyboard input passes with 0 findings |
| `MM-GOOD-WEB-02_static_title_screen` | HTML5 / WebGL | browser | Static HTML5 title screen flagged data-wishsmith-static="true" passes live CDP check with 0 false positives |
| `MM-GOOD-WEB-03_white_margin_centered_canvas` | HTML5 / WebGL | browser | Centered 600x400 HTML5 canvas on default white #FFFFFF page body (guards white-margin blowout) |
| `MM-GOOD-WEB-04_retro_monochrome_canvas` | HTML5 / WebGL | browser | High-contrast dark-on-white monochrome arcade canvas (guards Chrome Dino style false positive) |
| `MM-GOOD-WEB-05_multipage_entry_and_sprite_strip` | HTML5 / WebGL | browser | Multi-page index.html hub linking to play.html + 2441x130 horizontal 2D sprite strip PNG |
| `MM-GOOD-WEB-06_vendored_min_js_warn_only` | HTML5 / WebGL | static | Non-kid-safe HTML5 game with vendor/helper.min.js using new Function passes with warn only |
| `MM-GOOD-WEB-07_alt_html_protocol_relative_drawer` | HTML5 / WebGL | browser | HTML5 game with non-index root game.html, protocol-relative external CSS, offscreen slide-in menu drawer, and DOM Play button passes live Chrome CDP |
| `MM-GOOD-WEB-08_pwa_manifest_and_favicon` | Godot 4 | static | Valid HTML5 Canvas game with optional /manifest.json and /favicon.ico PWA links (warn-only) |

## Live Auto-Fix & End-to-End Proofs (`run_museum.mjs`)

| ID | Engine | Tier | Description |
|---|---|---|---|
| `CHAOS_BROKEN_FIXTURE_DETECT` | Godot 4 | static | Multi-bug chaos fixture end-to-end check (CHAOS_BROKEN_FIXTURE_DETECT) |
| `CHAOS_BROKEN_FIXTURE_REPAIR` | Godot 4 | runtime | Multi-bug chaos fixture end-to-end check (CHAOS_BROKEN_FIXTURE_REPAIR) |
| `MM-009_AUTOFIX_TABLE_SNAP` | Godot 4 | runtime | Live deterministic auto-fix & post-check proof (MM-009_AUTOFIX_TABLE_SNAP) |
| `MM-014_AUTOFIX_MASK` | Godot 4 | static | Live deterministic auto-fix & post-check proof (MM-014_AUTOFIX_MASK) |
| `MM-017_AUTOFIX_STATICBODY_SUNK` | Godot 4 | runtime | Live deterministic auto-fix & post-check proof (MM-017_AUTOFIX_STATICBODY_SUNK) |
| `MM-027_AUTOFIX_NEG_SCALE` | Godot 4 | static | Live deterministic auto-fix & post-check proof (MM-027_AUTOFIX_NEG_SCALE) |
| `MM-052_AUTOFIX_NEG_TRANSFORM3D` | Godot 4 | static | Live deterministic auto-fix & post-check proof (MM-052_AUTOFIX_NEG_TRANSFORM3D) |
| `MM-020_AUTOFIX_GD3_SYNTAX` | Godot 4 | static | Live deterministic auto-fix & post-check proof (MM-020_AUTOFIX_GD3_SYNTAX) |
| `MM-002_AUTOFIX_UNDERGROUND_CAM` | Godot 4 | static | Live deterministic auto-fix & post-check proof (MM-002_AUTOFIX_UNDERGROUND_CAM) |
| `MM-008_AUTOFIX_MISSING_FLOOR` | Godot 4 | static | Live deterministic auto-fix & post-check proof (MM-008_AUTOFIX_MISSING_FLOOR) |
| `MM-064_AUTOFIX_TSCN_SYNTAX` | Godot 4 | static | Live deterministic auto-fix & post-check proof (MM-064_AUTOFIX_TSCN_SYNTAX) |
| `MM-065_AUTOFIX_INLINE_MESH_CTOR` | Godot 4 | static | Live deterministic auto-fix & post-check proof (MM-065_AUTOFIX_INLINE_MESH_CTOR) |
| `MM-068_AUTOFIX_SUBRESOURCE_REORDER` | Godot 4 | static | Live deterministic auto-fix & post-check proof (MM-068_AUTOFIX_SUBRESOURCE_REORDER) |
| `MM-069_AUTOFIX_HEADER_PROPS` | Godot 4 | static | Live deterministic auto-fix & post-check proof (MM-069_AUTOFIX_HEADER_PROPS) |
| `MM-070_AUTOFIX_BOXSHAPE3D_EXTENTS` | Godot 4 | static | Live deterministic auto-fix & post-check proof (MM-070_AUTOFIX_BOXSHAPE3D_EXTENTS) |
| `MM-071_AUTOFIX_UNQUOTED_SUBRESOURCE_REF` | Godot 4 | static | Live deterministic auto-fix & post-check proof (MM-071_AUTOFIX_UNQUOTED_SUBRESOURCE_REF) |
| `MM-072_AUTOFIX_DANGLING_MESH_SHAPE` | Godot 4 | static | Live deterministic auto-fix & post-check proof (MM-072_AUTOFIX_DANGLING_MESH_SHAPE) |
| `MM-073_AUTOFIX_PROJECT_GODOT_YAML` | Godot 4 | static | Live deterministic auto-fix & post-check proof (MM-073_AUTOFIX_PROJECT_GODOT_YAML) |
| `MM-075_AUTOFIX_TOML_NODE_BLOCKS` | Godot 4 | static | Live deterministic auto-fix & post-check proof (MM-075_AUTOFIX_TOML_NODE_BLOCKS) |
| `MM-076_AUTOFIX_CLASS_HEADERS` | Godot 4 | static | Live deterministic auto-fix & post-check proof (MM-076_AUTOFIX_CLASS_HEADERS) |
| `MM-077_AUTOFIX_NODE_SUBRES_AND_MESH_SHAPE` | Godot 4 | static | Live deterministic auto-fix & post-check proof (MM-077_AUTOFIX_NODE_SUBRES_AND_MESH_SHAPE) |
| `MM-078_AUTOFIX_MISSING_CAMERA3D` | Godot 4 | static | Live deterministic auto-fix & post-check proof (MM-078_AUTOFIX_MISSING_CAMERA3D) |
| `MM-UNI-002_AUTOFIX_SCALE` | Unity (Offline) | static | Live deterministic auto-fix & post-check proof (MM-UNI-002_AUTOFIX_SCALE) |
| `MM-UNI-006_AUTOFIX_CONVEX` | Unity (Offline) | static | Live deterministic auto-fix & post-check proof (MM-UNI-006_AUTOFIX_CONVEX) |
| `MM-UNI-005_AUTOFIX_MISSING_CAM` | Unity (Offline) | static | Live deterministic auto-fix & post-check proof (MM-UNI-005_AUTOFIX_MISSING_CAM) |
| `MM-UNI-013_AUTOFIX_CAMERA_CLASSID` | Unity (Offline) | static | Live deterministic auto-fix & post-check proof (MM-UNI-013_AUTOFIX_CAMERA_CLASSID) |
| `MM-WEB-005_AUTOFIX_COPPA` | HTML5 / WebGL | static | Live deterministic auto-fix & post-check proof (MM-WEB-005_AUTOFIX_COPPA) |
| `MM-WEB-013_AUTOFIX_HUD_CLIP` | HTML5 / WebGL | runtime | Live deterministic auto-fix & post-check proof (MM-WEB-013_AUTOFIX_HUD_CLIP) |
| `MM-WEB-014_AUTOFIX_CANVAS_SIZE` | HTML5 / WebGL | runtime | Live deterministic auto-fix & post-check proof (MM-WEB-014_AUTOFIX_CANVAS_SIZE) |
| `MM-WEB-023_AUTOFIX_CANVAS_RAF` | HTML5 / WebGL | runtime | Live deterministic auto-fix & post-check proof (MM-WEB-023_AUTOFIX_CANVAS_RAF) |
| `MM-081_AUTOFIX_WEB_API_404` | HTML5 / WebGL | static | Live deterministic auto-fix & post-check proof (MM-081_AUTOFIX_WEB_API_404) |
| `MM-079_AUTOFIX_GLB_WEBP` | HTML5 / WebGL | static | Live deterministic auto-fix & post-check proof (MM-079_AUTOFIX_GLB_WEBP) |
| `MM-080_AUTOFIX_GODOT_ANIM_GUARD` | Godot 4 | static | Live deterministic auto-fix & post-check proof (MM-080_AUTOFIX_GODOT_ANIM_GUARD) |
| `MM-082_AUTOFIX_OMI_COLLIDER` | Godot 4 | static | Live deterministic auto-fix & post-check proof (MM-082_AUTOFIX_OMI_COLLIDER) |
| `MM-083_AUTOFIX_INPUTMAP_TYPO` | Godot 4 | static | Live deterministic auto-fix & post-check proof (MM-083_AUTOFIX_INPUTMAP_TYPO) |
| `MM-084_AUTOFIX_GLB_CACHE_EXIT` | Godot 4 | static | Live deterministic auto-fix & post-check proof (MM-084_AUTOFIX_GLB_CACHE_EXIT) |
| `MM-AST-006_OVERSIZED_WAV_E2E` | HTML5 / WebGL | runtime | Ephemeral >5 MB uncompressed WAV detection proof (MM-AST-006_OVERSIZED_WAV_E2E) |
| `HEAL_GODOT_BROKEN_E2E` | Godot 4 | runtime | One-command wishsmith heal closed-loop verification (HEAL_GODOT_BROKEN_E2E) |
| `HEAL_UNITY_BROKEN_E2E` | Unity (Offline) | runtime | One-command wishsmith heal closed-loop verification (HEAL_UNITY_BROKEN_E2E) |
| `HEAL_WEB_CLIPPED_HUD_E2E` | HTML5 / WebGL | runtime | One-command wishsmith heal closed-loop verification (HEAL_WEB_CLIPPED_HUD_E2E) |
| `COMPILE_WEB_RECIPE_LIVE_E2E` | HTML5 / WebGL | runtime | Dual-target --target web recipe compilation + live CDP input verification (COMPILE_WEB_RECIPE_LIVE_E2E) |
