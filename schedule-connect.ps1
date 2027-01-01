# Creates (or updates) the Windows scheduled task that runs connect.js every
# Monday at 8:00 PM. If that run is missed because the PC is off, asleep or
# signed out, it happens the next time you sign in or the PC wakes up that
# week. Weeks run Monday to Sunday, like connect.js's cap of 200 invites a week.
#
#   Create / update:  powershell -ExecutionPolicy Bypass -File schedule-connect.ps1
#   Remove:           powershell -ExecutionPolicy Bypass -File schedule-connect.ps1 -Remove
#
# No admin rights needed. The task runs as you, only while you are signed in.
# Nothing opens on screen: connect.js runs headless and PowerShell runs hidden.
# A Windows notification says what each run did (see run-connect.ps1).

param([switch]$Remove)

$taskName = "LinkedIn connect.js weekly"
$user = "$env:USERDOMAIN\$env:USERNAME"

if ($Remove) {
  Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
  Write-Host "Removed the task '$taskName'."
  exit
}

$runner = Join-Path $PSScriptRoot "run-connect.ps1"

# conhost.exe opens PowerShell in the classic console instead of Windows Terminal
# (the default terminal), so -WindowStyle Hidden really hides it: no window at
# sign-in or wake, and none to close by mistake during a run. conhost doesn't
# pass on the exit code, so Task Scheduler's "Last Run Result" always shows 0;
# logs\schedule.log says what each start did. With -IfDue, run-connect.ps1 exits
# right away unless this week's run is still due.
$action = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\conhost.exe" `
  -Argument "$PSHOME\powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$runner`" -IfDue" `
  -WorkingDirectory $PSScriptRoot

# Monday 8 PM. run-connect.ps1 counts a week's run as due from this day and
# time, so change it there too.
$weekly = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday -At "8:00PM"

# Catch-up for a missed Monday: the task also starts at every sign-in and every
# wake from sleep, and run-connect.ps1 runs the week's batch if it is still due
# (until Sunday). Windows' own catch-up (StartWhenAvailable, kept below) did
# not start a run that was missed while the PC was shut down. With Fast Startup
# on, shutting down also signs you out.
$logon = New-ScheduledTaskTrigger -AtLogOn -User $user

# Wake from sleep: Power-Troubleshooter event 1, "The system has returned from a low power state"
$eventTriggerClass = Get-CimClass -Namespace Root/Microsoft/Windows/TaskScheduler -ClassName MSFT_TaskEventTrigger
$wake = New-CimInstance -CimClass $eventTriggerClass -ClientOnly
$wake.Enabled = $true
$wake.Subscription = '<QueryList><Query Id="0" Path="System"><Select Path="System">' +
  "*[System[Provider[@Name='Microsoft-Windows-Power-Troubleshooter'] and EventID=1]]" +
  '</Select></Query></QueryList>'

# The battery switches let it run on a laptop that isn't plugged in. A run is
# stopped if it lasts over 4 hours, and a second run never starts while one is
# still going.
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable `
  -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Hours 4) `
  -MultipleInstances IgnoreNew

$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $taskName -Action $action `
  -Trigger @($weekly, $logon, $wake) -Settings $settings -Principal $principal -Force `
  -Description "Runs connect.js (LinkedIn connection invites) every Monday 8 PM, up to 200 a week (Monday to Sunday). A missed run happens at the next sign-in or wake from sleep that week." | Out-Null

$info = Get-ScheduledTaskInfo -TaskName $taskName
Write-Host "Task '$taskName' is set. Next Monday run: $($info.NextRunTime)"
