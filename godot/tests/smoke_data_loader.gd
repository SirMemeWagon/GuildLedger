extends SceneTree
## Headless smoke test verifying DataLoader parses all 5 synced JSON files
## and matches Guild Ledger's canonical counts.

const EXPECTED := {
	"districts": 5,
	"venues": 12,
	"npcs": 17,
	"goods": 9,
	"cast": 5,
}


func _init() -> void:
	var loader_script: Script = load("res://autoload/data_loader.gd")
	var loader: Node = loader_script.new()
	var result: Dictionary = loader.load_all()
	var counts: Dictionary = result.get("counts", {})
	var errors: PackedStringArray = result.get("errors", PackedStringArray())

	print("DataLoader counts: %s" % loader.summary_line())

	var failed := false
	if not result.get("ok", false):
		printerr("FAIL - DataLoader reported errors: %s" % ", ".join(errors))
		failed = true

	for key in EXPECTED.keys():
		var actual: int = int(counts.get(key, -1))
		var expected: int = int(EXPECTED[key])
		if actual != expected:
			printerr("FAIL - %s: expected %d, got %d" % [key, expected, actual])
			failed = true
		else:
			print("PASS - %s == %d" % [key, actual])

	loader.free()
	quit(1 if failed else 0)
