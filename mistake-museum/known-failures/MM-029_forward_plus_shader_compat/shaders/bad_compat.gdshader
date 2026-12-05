shader_type spatial;
uniform sampler2D norm_rough : hint_normal_roughness_texture;

void fragment() {
	ALBEDO = texture(norm_rough, SCREEN_UV).rgb;
}
