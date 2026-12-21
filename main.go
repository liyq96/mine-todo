package main

import (
	"embed"
	"log"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	guard, acquired, err := acquireSingleInstance(singleInstanceUniqueID)
	if err != nil {
		log.Printf("single instance check failed: %v", err)
	} else if !acquired {
		return
	}
	if guard != nil {
		defer guard.Release()
	}

	app, err := NewApp()
	if err != nil {
		log.Fatalf("create app: %v", err)
	}
	app.singleInstance = guard
	app.trayAutoStart = true
	app.reminderAutoStart = true
	if guard != nil {
		guard.Watch(func() {
			_ = app.SummonWindow()
		})
	}

	appOptions := &options.App{
		Title:            "Mine ToDo",
		Width:            1360,
		Height:           860,
		MinWidth:         1080,
		MinHeight:        720,
		DisableResize:    false,
		Frameless:        false,
		AssetServer:      &assetserver.Options{Assets: assets},
		BackgroundColour: &options.RGBA{R: 255, G: 255, B: 255, A: 1},
		OnStartup:        app.startup,
		OnBeforeClose:    app.beforeClose,
		OnShutdown:       app.shutdown,
		Bind: []interface{}{
			app,
		},
	}
	if !nativeSingleInstance() {
		appOptions.SingleInstanceLock = &options.SingleInstanceLock{
			UniqueId: singleInstanceUniqueID,
			OnSecondInstanceLaunch: func(_ options.SecondInstanceData) {
				_ = app.SummonWindow()
			},
		}
	}

	err = wails.Run(appOptions)
	if err != nil {
		log.Fatalf("run app: %v", err)
	}
}
