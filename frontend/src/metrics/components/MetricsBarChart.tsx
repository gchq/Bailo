import dayjs, { type Dayjs } from '@dayjs'
import { Stack, type SxProps, type Theme } from '@mui/material'
import { cheerfulFiestaPaletteDark } from '@mui/x-charts'
import { BarChart, type BarChartProps } from '@mui/x-charts/BarChart'
import { useGetVolumeForModel } from 'actions/metrics'
import { useEffect, useEffectEvent, useState } from 'react'
import { MonthlyUploadsSelector } from 'src/metrics/components/MonthlyUploadsSelector'
import { type ModelVolume, type ModelVolumeData } from 'types/types'
import { formatDateStringAsMonthAndYear, setAsFirstDayOfMonth, setAsLastDayOfMonth } from 'utils/dateUtils'
import { dateFormat, filterSelectTypes } from 'utils/metricsUtils'

export const metricsBarChartStyle = {
  config: {
    height: 250,
    margin: { left: 0 },
    yAxis: [{ width: 50 }],
    colors: cheerfulFiestaPaletteDark,
    borderRadius: 2,
  } satisfies Partial<BarChartProps>,
  sx: {
    '& .MuiBarElement-root': {
      transformBox: 'fill-box',
      transformOrigin: 'center bottom',
      transition: 'transform 0.15s, filter 0.15s',
    },
    '& .MuiChartsAxisHighlight-root': {
      fill: (theme) => theme.palette.action.hover,
      fillOpacity: 1,
    },
  } satisfies SxProps<Theme>,
}

type BarChartRow = {
  label: string
} & Record<string, number | string>

interface MetricsBarChartProps {
  organisationList: string[]
  selectedOrganisation: string
  onSelectMonth: (month: string) => void
}

export function MetricsBarChart({ organisationList, selectedOrganisation, onSelectMonth }: MetricsBarChartProps) {
  const [structuredModelVolume, setStructuredModelVolume] = useState<BarChartRow[]>([])
  const [startDate, setStartDate] = useState<Dayjs | null>(null)
  const [endDate, setEndDate] = useState<Dayjs | null>(dayjs(new Date()))
  const [errorMessage, setErrorMessage] = useState('')
  const [barChartConfig, setBarChartConfig] = useState<Partial<BarChartProps>>(metricsBarChartStyle.config)

  const { modelVolume } = useGetVolumeForModel(
    'month',
    `${startDate ? setAsFirstDayOfMonth(startDate) : setAsFirstDayOfMonth(dayjs(new Date()))}`,
    `${endDate ? setAsLastDayOfMonth(endDate) : setAsLastDayOfMonth(dayjs(new Date()))}`,
  )

  const updateStartDate = useEffectEvent((newDate: Date) => {
    setStartDate(dayjs(newDate))
  })

  useEffect(() => {
    if (!startDate) {
      const updatedStartDate = new Date()
      updatedStartDate.setFullYear(updatedStartDate.getFullYear() - 1)
      updateStartDate(updatedStartDate)
    }
  }, [startDate])

  const updateModelVolume = useEffectEvent((modelVolume: ModelVolume, changedOrganisation: string) => {
    setBarChartConfig((prev) => ({
      ...prev,
      hideLegend: changedOrganisation !== filterSelectTypes.ALL,
    }))
    if (modelVolume.data) {
      const updatedStructure = modelVolume.data.map((volumeData: ModelVolumeData) => {
        const formattedDate = formatDateStringAsMonthAndYear(volumeData.startDate)

        const incrementObject = {
          label: formattedDate,
          month: dayjs(volumeData.startDate).format(dateFormat),
        }

        Object.entries(volumeData.organisations)
          .filter(([org]) => changedOrganisation === filterSelectTypes.ALL || org === changedOrganisation)
          .forEach(([org, count]) => {
            incrementObject[org] = count
          })

        return incrementObject
      })
      setStructuredModelVolume(updatedStructure)
    }
  })

  useEffect(() => {
    if (modelVolume) {
      updateModelVolume(modelVolume, selectedOrganisation)
    }
  }, [modelVolume, selectedOrganisation])

  return (
    <Stack spacing={2}>
      <MonthlyUploadsSelector
        startDate={startDate}
        endDate={endDate}
        errorMessage={errorMessage}
        onStartDateChange={(newValue) => {
          setStartDate(newValue)
          setErrorMessage('')
        }}
        onEndDateChange={(newValue) => {
          setEndDate(newValue)
          setErrorMessage('')
        }}
      />
      <BarChart
        dataset={structuredModelVolume}
        series={[
          ...organisationList.map((organisation) => ({
            dataKey: organisation,
            label: organisation,
          })),
        ]}
        xAxis={[{ dataKey: 'label' }]}
        axisHighlight={{ x: 'band' }}
        onAxisClick={(_, params) => {
          if (params?.dataIndex == null) {
            return
          }
          const row = structuredModelVolume[params.dataIndex]
          if (row?.month) {
            onSelectMonth(row.month as string)
          }
        }}
        sx={{ cursor: 'pointer', ...metricsBarChartStyle.sx }}
        {...barChartConfig}
      />
    </Stack>
  )
}
