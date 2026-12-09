package tui

import (
	"context"
	"errors"
	"net/http"
	"time"
	"unicode/utf8"

	"github.com/gdamore/tcell/v2"
	"github.com/rivo/tview"

	"github.com/ThanhThien334/MangaHub/internal/client"
	"github.com/ThanhThien334/MangaHub/internal/tui/screens"
)

type AppState struct {
	User  client.User
	Token string
}

type App struct {
	ui       *tview.Application
	pages    *tview.Pages
	status   *tview.TextView
	api      *client.APIClient
	state    AppState
	login    *screens.Login
	register *screens.Register
	main     *screens.Main
	current  string
	ctx      context.Context
	cancel   context.CancelFunc
}

func New(api *client.APIClient) *App {
	a := &App{
		ui:     tview.NewApplication(),
		pages:  tview.NewPages(),
		status: tview.NewTextView(),
		api:    api,
	}
	a.login = screens.NewLogin(a.status, a.submitLogin, a.showRegister, a.quit)
	a.register = screens.NewRegister(a.submitRegister, a.showLogin, a.quit)
	a.pages.AddPage("login", a.login.View(a.status), true, false)
	a.pages.AddPage("register", a.register.View(a.status), true, false)
	a.Navigate("login")
	a.ui.SetRoot(a.pages, true)
	a.ui.SetFocus(a.login.Form)
	a.ui.SetInputCapture(a.onKey)
	a.ui.EnableMouse(true)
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
	if event.Key() == tcell.KeyCtrlC || event.Key() == tcell.KeyCtrlQ {
		a.quit()
		return nil
	}
	return event
}

func (a *App) Run() error {
	a.ctx, a.cancel = context.WithCancel(context.Background())
	defer a.cancel()
	go a.pollHealth(a.ctx)
	return a.ui.Run()
}

func (a *App) submitLogin(username, password string) {
	a.login.SetBusy(true)
	a.login.SetMessage("Signing in...", false)
	go func() {
		result, err := a.api.Login(a.requestContext(), username, password)
		a.Do(func() {
			a.login.SetBusy(false)
			if err != nil {
				a.login.SetMessage(err.Error(), true)
				return
			}
			a.state = AppState{User: result.User, Token: result.Token}
			a.openMain()
		})
	}()
}

func (a *App) submitRegister(username, email, password, confirm string) {
	if password != confirm {
		a.register.SetMessage("Passwords do not match.", true)
		return
	}
	if utf8.RuneCountInString(password) < 8 || len([]byte(password)) > 72 {
		a.register.SetMessage("Password must be at least 8 characters and at most 72 bytes.", true)
		return
	}
	a.register.SetBusy(true)
	a.register.SetMessage("Creating account...", false)
	go func() {
		user, err := a.api.Register(a.requestContext(), username, email, password)
		a.Do(func() {
			a.register.SetBusy(false)
			if err != nil {
				a.register.SetMessage(err.Error(), true)
				return
			}
			a.login.Username.SetText(user.Username)
			a.login.ClearPassword()
			a.login.SetMessage("Account created. Please log in.", false)
			a.Navigate("login")
			a.ui.SetFocus(a.login.Form)
		})
	}()
}

func (a *App) checkSession() {
	if a.main == nil {
		return
	}
	a.main.SetBusy(true)
	a.main.SetMessage("Checking session...", false)
	go func() {
		user, err := a.api.Me(a.requestContext())
		a.Do(func() {
			a.main.SetBusy(false)
			if err != nil {
				var apiErr *client.APIError
				if errors.As(err, &apiErr) && apiErr.StatusCode == http.StatusUnauthorized {
					a.logout()
					return
				}
				a.main.SetMessage(err.Error(), true)
				return
			}
			a.state.User = user
			a.main.SetMessage("Session is valid.", false)
		})
	}()
}

func (a *App) openMain() {
	a.api.SetToken(a.state.Token)
	a.main = screens.NewMain(a.state.User.Username, a.status, a.checkSession, a.logout, a.quit)
	a.pages.RemovePage("main")
	a.pages.AddPage("main", a.main.View(a.status), true, false)
	a.Navigate("main")
	a.ui.SetFocus(a.main.Form)
}

func (a *App) logout() {
	a.api.SetToken("")
	a.state = AppState{}
	a.login.ClearPassword()
	a.login.SetMessage("", false)
	a.register.ClearPasswords()
	a.register.SetMessage("", false)
	a.Navigate("login")
	a.ui.SetFocus(a.login.Form)
}

func (a *App) showLogin() {
	a.Navigate("login")
	a.ui.SetFocus(a.login.Form)
}

func (a *App) showRegister() {
	a.register.SetMessage("", false)
	a.Navigate("register")
	a.ui.SetFocus(a.register.Form)
}

func (a *App) quit() {
	if a.cancel != nil {
		a.cancel()
	}
	a.ui.Stop()
}

func (a *App) requestContext() context.Context {
	if a.ctx != nil {
		return a.ctx
	}
	return context.Background()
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
