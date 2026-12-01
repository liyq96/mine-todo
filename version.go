package main

// Build-time metadata can be overridden via -ldflags:
// -X main.appVersion=1.1.0 -X main.appReleaseDate=2026-12-01
var (
	appVersion     = "1.0.0"
	appReleaseDate = "2026-04-30"
	updateRepo     = "liyq96/mine-todo"
	updateFeedURL  = ""
)
