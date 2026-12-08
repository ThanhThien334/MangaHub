package tui

import (
	"context"
	"time"

	"github.com/gdamore/tcell/v2"
	"github.com/rivo/tview"

	"github.com/ThanhThien334/MangaHub/internal/client"
	"github.com/ThanhThien334/MangaHub/internal/tui/screens"
)

type App struct {
	ui       *tview.Application
	pages    *tview.Pages
	status   *tview.TextView
	api      *client.APIClient
	current  string
	stopPoll context.CancelFunc
}

func New(api *client.APIClient) *App {
	a := &App{
		ui:     tview.NewApplication(),
		pages:  tview.NewPages(),
		status: tview.NewTextView(),
		api:    api,
	}

	a.Register("home", screens.Home(a.status))
	a.Navigate("home")

	a.ui.SetRoot(a.pages, true)
	a.ui.SetInputCapture(a.onKey)
	return a
}

func (a *App) Register(name string, screen tview.Primitive) {
	a.pages.AddPage(name, screen, true, false)
}

func (a *App) Navigate(name string) {
	a.current = name
	a.pages.SwitchToPage(name)
}

func (a *App) Do(update func()) {
	a.ui.QueueUpdateDraw(update)
}

func (a *App) onKey(event *tcell.EventKey) *tcell.EventKey {
	if event.Key() == tcell.KeyCtrlC {
		if a.stopPoll != nil {
			a.stopPoll()
		}
		return event
	}
	if event.Key() == tcell.KeyRune && event.Rune() == 'q' && a.current == "home" {
		if a.stopPoll != nil {
			a.stopPoll()
		}
		a.ui.Stop()
		return nil
	}
	return event
}

func (a *App) Run() error {
	ctx, cancel := context.WithCancel(context.Background())
	a.stopPoll = cancel
	defer cancel()

	go a.pollHealth(ctx)
	return a.ui.Run()
}

func (a *App) pollHealth(ctx context.Context) {
	check := func() {
		checkCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
		err := a.api.Health(checkCtx)
		cancel()

		if ctx.Err() != nil {
			return
		}
		a.Do(func() {
			if err != nil {
				a.status.SetText("API: OFFLINE")
			} else {
				a.status.SetText("API: OK")
			}
		})
	}

	check()
	ticker := time.NewTicker(2 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			check()
		}
	}
}
