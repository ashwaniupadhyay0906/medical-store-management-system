Option Explicit

Dim shell, appFolder, nodePath
Set shell = CreateObject("WScript.Shell")
appFolder = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
nodePath = shell.ExpandEnvironmentStrings("%ProgramFiles%") & "\nodejs\node.exe"
shell.CurrentDirectory = appFolder
shell.Environment("Process")("PORT") = "3020"
shell.Run Chr(34) & nodePath & Chr(34) & " " & Chr(34) & appFolder & "\server.js" & Chr(34), 0, False
WScript.Sleep 1500
shell.Run "http://localhost:3020", 1, False
