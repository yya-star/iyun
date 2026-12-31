; Installs Iyun for the current user, without administrator rights.
; makensis /DEXE=path\to\iyun.exe installer.nsi
Unicode true
!include MUI2.nsh
!include LogicLib.nsh
; The version of Cargo.toml. A test checks that the two agree.
!ifndef VERSION
  !define VERSION "2.3"
!endif
!ifndef EXE
  !define EXE "target\release\iyun.exe"
!endif
!ifndef OUT
  !define OUT "Iyun-${VERSION}-Setup.exe"
!endif
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Iyun"
!define WEBVIEW "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"

Name "עיון"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\Iyun"
InstallDirRegKey HKCU "${KEY}" "InstallLocation"
RequestExecutionLevel user
SetCompressor /SOLID lzma
VIProductVersion "${VERSION}.0.0"
VIAddVersionKey /LANG=1037 "ProductName" "עיון"
VIAddVersionKey /LANG=1037 "FileDescription" "התקנת עיון"
VIAddVersionKey /LANG=1037 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1037 "LegalCopyright" ""

!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\Iyun.exe"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Hebrew"

; An open window holds the program file. The user closes it, never the installer.
!macro FREE un
Function ${un}WaitClosed
  again:
  ${If} ${FileExists} "$INSTDIR\Iyun.exe"
    ClearErrors
    FileOpen $0 "$INSTDIR\Iyun.exe" a
    ${If} ${Errors}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "עיון פתוחה. יש לסגור את כל חלונותיה ולנסות שוב." /SD IDCANCEL IDRETRY again
      SetErrorLevel 2
      Quit
    ${EndIf}
    FileClose $0
  ${EndIf}
FunctionEnd
!macroend
!insertmacro FREE ""
!insertmacro FREE "un."

Section "עיון" Main
  SectionIn RO
  Call WaitClosed
  SetOutPath "$INSTDIR"
  File "/oname=Iyun.exe" "${EXE}"
  ; The guide has the version in its name: the one of an older version goes.
  Delete "$INSTDIR\Iyun-*-Guide-HE.md"
  File "Iyun-${VERSION}-Guide-HE.md"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\עיון.lnk" "$INSTDIR\Iyun.exe"
  WriteRegStr HKCU "${KEY}" "DisplayName" "עיון"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\Iyun.exe"
  WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
  ReadRegStr $0 HKLM "SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\${WEBVIEW}" "pv"
  ${If} $0 == ""
    ReadRegStr $0 HKCU "Software\Microsoft\EdgeUpdate\Clients\${WEBVIEW}" "pv"
  ${EndIf}
  ${If} $0 == ""
  ${OrIf} $0 == "0.0.0.0"
    MessageBox MB_YESNO|MB_ICONINFORMATION "עיון צריכה את הרכיב Microsoft Edge WebView2 Runtime, והוא לא נמצא במחשב. לפתוח את דף ההורדה של Microsoft?" /SD IDNO IDNO skip
    ExecShell "open" "https://developer.microsoft.com/microsoft-edge/webview2/"
    skip:
  ${EndIf}
SectionEnd

Section /o "קיצור בשולחן העבודה" Desk
  CreateShortcut "$DESKTOP\עיון.lnk" "$INSTDIR\Iyun.exe"
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${Main} "התוכנה והמדריך. ההערות וההעדפות הקיימות אינן משתנות."
  !insertmacro MUI_DESCRIPTION_TEXT ${Desk} "סמל של עיון בשולחן העבודה."
!insertmacro MUI_FUNCTION_DESCRIPTION_END

; Only what was installed is removed. The notes in %APPDATA%\Iyun stay.
Section "Uninstall"
  Call un.WaitClosed
  Delete "$INSTDIR\Iyun.exe"
  Delete "$INSTDIR\Iyun-*-Guide-HE.md"
  Delete "$INSTDIR\Uninstall.exe"
  ; What the view inside the window kept for itself: beside the program in
  ; older versions, and beside the personal files since 2.2.
  RMDir /r "$INSTDIR\Iyun.exe.WebView2"
  RMDir /r "$LOCALAPPDATA\Iyun\WebView"
  RMDir "$LOCALAPPDATA\Iyun"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\עיון.lnk"
  Delete "$DESKTOP\עיון.lnk"
  DeleteRegKey HKCU "${KEY}"
SectionEnd
