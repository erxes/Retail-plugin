# What electron-builder's installer lacks: the setup link, the start with Windows, and its words in
# Mongolian. `package.json` has the rest.

!define SETUP_LINK "Software\Classes\erxes-pos"
!define START_WITH_WINDOWS "Software\Microsoft\Windows\CurrentVersion\Run"

!macro customHeader
  # Each of these is there already, in English.
  !pragma warning disable 6030
  LangString installing 1104 "erxes POS суулгаж байна, түр хүлээнэ үү..."
  LangString appRunning 1104 "erxes POS нээлттэй байна.$\r$\nOK дарж хаагаад үргэлжлүүлнэ үү."
  LangString appClosing 1104 "erxes POS хааж байна..."
  LangString appCannotBeClosed 1104 "erxes POS хаагдсангүй.$\r$\nӨөрөө хаагаад Retry дарна уу."
  LangString areYouSureToUninstall 1104 "erxes POS-ийг устгах уу? Борлуулалтын мэдээлэл компьютерт үлдэнэ."
  LangString uninstallFailed 1104 "Хуучин хувилбарыг устгаж чадсангүй. Дахин оролдоно уу."
  LangString x64WinRequired 1104 "erxes POS 64 битийн Windows дээр ажиллана."
  LangString win10Required 1104 "erxes POS Windows 10 ба түүнээс шинэ Windows дээр ажиллана."
!macroend

!macro customInit
  # On an older Windows it would install and never open.
  ${ifNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONEXCLAMATION "$(win10Required)" /SD IDOK
    Quit
  ${endIf}
!macroend

!macro customInstall
  WriteRegStr SHELL_CONTEXT "${SETUP_LINK}" "" "URL:${PRODUCT_NAME}"
  WriteRegStr SHELL_CONTEXT "${SETUP_LINK}" "URL Protocol" ""
  WriteRegStr SHELL_CONTEXT "${SETUP_LINK}\DefaultIcon" "" "$appExe,0"
  WriteRegStr SHELL_CONTEXT "${SETUP_LINK}\shell\open\command" "" '"$appExe" "%1"'
  # Whoever switches it off in Windows' settings keeps it off: Windows notes that elsewhere.
  WriteRegStr SHELL_CONTEXT "${START_WITH_WINDOWS}" "${APP_ID}" '"$appExe"'
!macroend

!macro customUnInstall
  # An update runs this too, for the version it replaces.
  ${ifNot} ${isUpdated}
    DeleteRegKey SHELL_CONTEXT "${SETUP_LINK}"
    DeleteRegValue SHELL_CONTEXT "${START_WITH_WINDOWS}" "${APP_ID}"
    # The installer kept for small updates; the shop's data stays.
    RMDir /r "$LOCALAPPDATA\${APP_PACKAGE_NAME}-updater"
  ${endIf}
!macroend
