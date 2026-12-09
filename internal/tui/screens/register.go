package screens

import (
	"github.com/gdamore/tcell/v2"
	"github.com/rivo/tview"
)

type Register struct {
	Form            *tview.Form
	Username        *tview.InputField
	Email           *tview.InputField
	Password        *tview.InputField
	ConfirmPassword *tview.InputField
	Message         *tview.TextView
}

func NewRegister(onRegister func(string, string, string, string), onLogin, onQuit func()) *Register {
	form := tview.NewForm()
	form.SetBorder(true).SetTitle(" Register ")
	screen := &Register{
		Form:            form,
		Username:        tview.NewInputField().SetLabel("Username: "),
		Email:           tview.NewInputField().SetLabel("Email: "),
		Password:        tview.NewInputField().SetLabel("Password: ").SetMaskCharacter('*'),
		ConfirmPassword: tview.NewInputField().SetLabel("Confirm password: ").SetMaskCharacter('*'),
		Message:         tview.NewTextView().SetDynamicColors(true),
	}
	screen.Form.AddFormItem(screen.Username)
	screen.Form.AddFormItem(screen.Email)
	screen.Form.AddFormItem(screen.Password)
	screen.Form.AddFormItem(screen.ConfirmPassword)
	screen.Form.AddButton("Register", func() {
		onRegister(screen.Username.GetText(), screen.Email.GetText(), screen.Password.GetText(), screen.ConfirmPassword.GetText())
	})
	screen.Form.AddButton("Login", onLogin)
	screen.Form.AddButton("Quit", onQuit)
	return screen
}

func (s *Register) View(status *tview.TextView) tview.Primitive {
	status.SetTextAlign(tview.AlignCenter)
	return tview.NewFlex().SetDirection(tview.FlexRow).
		AddItem(s.Form, 0, 1, true).
		AddItem(s.Message, 1, 0, false).
		AddItem(status, 1, 0, false)
}

func (s *Register) SetBusy(busy bool) {
	for i := 0; i < s.Form.GetButtonCount(); i++ {
		s.Form.GetButton(i).SetDisabled(busy)
	}
}

func (s *Register) SetMessage(message string, isError bool) {
	color := tcell.ColorGreen
	if isError {
		color = tcell.ColorRed
	}
	s.Message.SetTextColor(color).SetText(message)
}

func (s *Register) ClearPasswords() {
	s.Password.SetText("")
	s.ConfirmPassword.SetText("")
}
