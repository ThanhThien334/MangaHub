package screens

import (
	"github.com/gdamore/tcell/v2"
	"github.com/rivo/tview"
)

type Login struct {
	Form     *tview.Form
	Username *tview.InputField
	Password *tview.InputField
	Message  *tview.TextView
}

func NewLogin(status *tview.TextView, onLogin func(string, string), onRegister, onQuit func()) *Login {
	form := tview.NewForm()
	form.SetBorder(true).SetTitle(" Login ")
	screen := &Login{
		Form:     form,
		Username: tview.NewInputField().SetLabel("Username: "),
		Password: tview.NewInputField().SetLabel("Password: ").SetMaskCharacter('*'),
		Message:  tview.NewTextView().SetDynamicColors(true),
	}
	screen.Form.AddFormItem(screen.Username)
	screen.Form.AddFormItem(screen.Password)
	screen.Form.AddButton("Login", func() {
		onLogin(screen.Username.GetText(), screen.Password.GetText())
	})
	screen.Form.AddButton("Register", onRegister)
	screen.Form.AddButton("Quit", onQuit)
	return screen
}

func (s *Login) View(status *tview.TextView) tview.Primitive {
	status.SetTextAlign(tview.AlignCenter)
	return tview.NewFlex().SetDirection(tview.FlexRow).
		AddItem(s.Form, 0, 1, true).
		AddItem(s.Message, 1, 0, false).
		AddItem(status, 1, 0, false)
}

func (s *Login) SetBusy(busy bool) {
	for i := 0; i < s.Form.GetButtonCount(); i++ {
		s.Form.GetButton(i).SetDisabled(busy)
	}
}

func (s *Login) SetMessage(message string, isError bool) {
	color := tcell.ColorGreen
	if isError {
		color = tcell.ColorRed
	}
	s.Message.SetTextColor(color).SetText(message)
}

func (s *Login) ClearPassword() {
	s.Password.SetText("")
}
