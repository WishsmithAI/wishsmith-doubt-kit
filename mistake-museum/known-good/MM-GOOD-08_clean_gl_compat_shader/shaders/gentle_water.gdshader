shader_type spatial;

uniform vec4 water_color : source_color = vec4(0.28, 0.78, 0.90, 1.0);

void vertex() {
	VERTEX.y += sin(TIME * 2.0 + VERTEX.x) * 0.04;
}

void fragment() {
	ALBEDO = water_color.rgb;
	ROUGHNESS = 0.25;
}
