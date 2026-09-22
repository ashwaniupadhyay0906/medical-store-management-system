Option Explicit
Dim shell, appFolder, appPort, nodePath
Set shell = CreateObject("WScript.Shell")
appFolder = WScript.Arguments(0)
appPort = WScript.Arguments(1)
nodePath = shell.ExpandEnvironmentStrings("%ProgramFiles%") & "\nodejs\node.exe"
shell.CurrentDirectory = appFolder
shell.Environment("Process")("PORT") = appPort
shell.Run """" & nodePath & """ """" & appFolder & "server.js"""", 0, False
