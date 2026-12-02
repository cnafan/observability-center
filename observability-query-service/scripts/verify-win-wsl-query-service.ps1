[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$BaseUrl,

    [Parameter(Mandatory = $true)]
    [string]$ExpectedRunId,

    [switch]$SkipCertificateCheck
)

$ErrorActionPreference = 'Stop'
$workflowsUrl = "$($BaseUrl.TrimEnd('/'))/api/v1/observability/workflows"
$requestOptions = @{
    Method      = 'Post'
    ContentType = 'application/json'
    Body        = '{}'
    ErrorAction = 'Stop'
}
if ($SkipCertificateCheck) {
    $requestOptions.SkipCertificateCheck = $true
}

$workflowPage = Invoke-RestMethod -Uri $workflowsUrl @requestOptions
$workflow = @($workflowPage.items | Where-Object { $_.runId -eq $ExpectedRunId } | Select-Object -First 1)
if ($workflow.Count -eq 0) {
    $observed = @($workflowPage.items | ForEach-Object { $_.runId }) -join ', '
    throw "Expected run '$ExpectedRunId' was absent from the public endpoint. Runs returned: $observed"
}

function Invoke-WorkflowSignal {
    param(
        [string]$Signal,
        [string]$Method = 'Post'
    )

    $encodedRunId = [Uri]::EscapeDataString($ExpectedRunId)
    Invoke-RestMethod -Uri "$workflowsUrl/$encodedRunId/$Signal" @requestOptions
}

function Assert-SourceReady {
    param(
        [object]$Response,
        [string]$Signal
    )

    $sourceProperty = $Response.sourceStatus.PSObject.Properties[$Signal]
    if ($null -eq $sourceProperty -or $sourceProperty.Value.status -ne 'ready') {
        $status = if ($null -eq $sourceProperty) { 'missing' } else { $sourceProperty.Value.status }
        throw "Public $Signal source is '$status' for run '$ExpectedRunId'."
    }
}

$logs = Invoke-WorkflowSignal -Signal 'logs'
$metrics = Invoke-WorkflowSignal -Signal 'metrics'
$trace = Invoke-WorkflowSignal -Signal 'trace'
Assert-SourceReady -Response $logs -Signal 'log'
Assert-SourceReady -Response $metrics -Signal 'metric'
Assert-SourceReady -Response $trace -Signal 'trace'

$spanCount = 0
foreach ($resource in $trace.resourceSpans) {
    foreach ($scope in $resource.scopeSpans) {
        $spanCount += @($scope.spans).Count
    }
}

[pscustomobject]@{
    Endpoint        = $BaseUrl.TrimEnd('/')
    ExpectedRunId   = $ExpectedRunId
    WorkflowStatus  = $workflow[0].status
    WorkflowCount   = $workflowPage.aggregates.total
    LogCount        = @($logs.items).Count
    MetricCount     = @($metrics.signals).Count
    TraceSpanCount  = $spanCount
    Sources         = 'trace=ready, metric=ready, log=ready'
} | Format-List
