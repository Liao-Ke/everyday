import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig } from 'vitepress'
import { generateSidebar } from 'vitepress-sidebar';
import viteCompression from "vite-plugin-compression";

// ===== 仅编译最近三个月的故事 =====
// 目录结构：故事/{YYYY}年/{MM}月/{DD}日/*.md（月、日两位补零）
// 构建时按北京时间计算截止日期并动态生成排除规则，窗口随构建日期自动前移。
// 项目脚本与 Cloudflare Pages 都在仓库根目录执行，故用 cwd 定位，避免配置打包后 import.meta.url 失真
const STORY_ROOT = [
    join(process.cwd(), 'story', '故事'),
    join(process.cwd(), '故事'),
].find(candidate => existsSync(candidate))
const RECENT_MONTHS = 3

// 截止日期（含）：北京时间今天往前推 RECENT_MONTHS 个月；
// 目标月没有对应日期时（如 5 月 31 日往前推到 2 月）钳制到月末，避免 Date 自动进位多缩窗口。
function getCutoffDate(months: number) {
    const now = new Date(Date.now() + 8 * 60 * 60 * 1000) // 固定 UTC+8（中国无夏令时），不受构建机时区影响
    const totalMonths = now.getUTCFullYear() * 12 + now.getUTCMonth() - months
    const year = Math.floor(totalMonths / 12)
    const month = (totalMonths % 12) + 1
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
    return { year, month, day: Math.min(now.getUTCDate(), lastDay) }
}

const CUTOFF = getCutoffDate(RECENT_MONTHS)

// 判断某个日期是否早于截止日期
function isOlderThanCutoff(year: number, month: number, day: number) {
    if (year !== CUTOFF.year) return year < CUTOFF.year
    if (month !== CUTOFF.month) return month < CUTOFF.month
    return day < CUTOFF.day
}

// 扫描实际存在的年/月/日目录，生成两类排除规则：
// - srcExclude：相对 srcDir 的路径 glob，可精确到日
// - sidebarExclude：vitepress-sidebar 在每层目录用相对路径匹配，只能用「年/」「月/」目录名；
//   「01日/」这类模式会在所有月份层级生效而误伤其他月份，故日级别交给后置过滤
function collectStoryExcludes() {
    const srcExclude: string[] = []
    const sidebarExclude: string[] = []
    if (!STORY_ROOT) return { srcExclude, sidebarExclude }

    for (const yearDir of readdirSync(STORY_ROOT)) {
        const yearMatch = /^(\d{4})年$/.exec(yearDir)
        if (!yearMatch) continue
        const year = Number(yearMatch[1])
        if (year < CUTOFF.year) {
            srcExclude.push(`故事/${yearDir}/**`)
            sidebarExclude.push(`${yearDir}/`)
            continue
        }
        if (year > CUTOFF.year) continue

        const monthsPath = join(STORY_ROOT, yearDir)
        for (const monthDir of readdirSync(monthsPath)) {
            const monthMatch = /^(\d{2})月$/.exec(monthDir)
            if (!monthMatch) continue
            const month = Number(monthMatch[1])
            if (month < CUTOFF.month) {
                srcExclude.push(`故事/${yearDir}/${monthDir}/**`)
                sidebarExclude.push(`${monthDir}/`)
                continue
            }
            if (month > CUTOFF.month) continue

            const daysPath = join(monthsPath, monthDir)
            for (const dayDir of readdirSync(daysPath)) {
                const dayMatch = /^(\d{2})日$/.exec(dayDir)
                if (!dayMatch) continue
                if (Number(dayMatch[1]) < CUTOFF.day) {
                    srcExclude.push(`故事/${yearDir}/${monthDir}/${dayDir}/**`)
                }
            }
        }
    }
    return { srcExclude, sidebarExclude }
}

const { srcExclude: recentStorySrcExclude, sidebarExclude: recentStorySidebarExclude } = collectStoryExcludes()

// 侧边栏后置过滤：剔除截止日之前的条目（补齐日级别精度），空分组一并移除
type SidebarItem = { text?: string; link?: string; items?: SidebarItem[] }

function isOldStoryLink(link: string) {
    // 仅作用于「故事」侧边栏；插件生成的是相对链接（2026年/12月/01日/...），base 由 /故事/ 拼接
    const match = /(\d{4})年\/(\d{2})月\/(\d{2})日\//.exec(link)
    return !!match && isOlderThanCutoff(Number(match[1]), Number(match[2]), Number(match[3]))
}

function pruneOldStoryItems(items: SidebarItem[]): SidebarItem[] {
    return items.flatMap(item => {
        if (item.items) {
            const children = pruneOldStoryItems(item.items)
            if (children.length === 0 && !item.link) return []
            return [{ ...item, items: children }]
        }
        return item.link && isOldStoryLink(item.link) ? [] : [item]
    })
}

// 生成侧边栏：词云全部保留；故事按截止日期过滤（年/月目录交给插件，日级别后置过滤）
const sidebar = generateSidebar([{
    documentRootPath: '/story',
    scanStartPath: "词云",
    resolvePath: "/词云/",
    basePath: "/词云/",
    useTitleFromFileHeading: true,
    useTitleFromFrontmatter: true,
    collapsed: true,
}, {
    documentRootPath: '/story',
    scanStartPath: "故事",
    resolvePath: "/故事/",
    basePath: "/故事/",
    useTitleFromFileHeading: true,
    useTitleFromFrontmatter: true,
    collapsed: true,
    excludeByGlobPattern: recentStorySidebarExclude
}]) as Record<string, { items?: SidebarItem[] }>

const storySidebar = sidebar['/故事/']
if (storySidebar?.items) {
    storySidebar.items = pruneOldStoryItems(storySidebar.items)
}

export default defineConfig({
    title: '每日 AI 小故事',
    description: '根据金山每日一句使用AI生成的小故事，每日更新，提供独特阅读体验。',
    lang: 'zh-CN',
    lastUpdated: true,
    cleanUrls: false,
    srcExclude: recentStorySrcExclude,
    sitemap: {
        hostname: 'https://story-aii.pages.dev',
        xslUrl: '/sitemap.xsl',
        xmlns: {
            news: false,
            xhtml: true,
            image: false,
            video: false
        }
    },
    head: [
        ['meta', { property: 'og:title', content: '每日AI生成小故事 - 基于金山每日一句' }],
        ['meta', { property: 'og:description', content: '根据金山每日一句使用AI生成的小故事，每日更新，提供独特阅读体验。' }],
        ['meta', { property: 'og:image', content: '/favicon.ico' }],
        ['link', { rel: 'shortcut icon', href: '/favicon.ico' }],
        ['meta', { name: 'twitter:title', content: '每日AI生成小故事 - 基于金山每日一句' }],
        ['meta', { name: 'twitter:description', content: '根据金山每日一句使用AI生成的小故事，每日更新，提供独特阅读体验。' }],
    ],
    vite: {
        plugins: [
            viteCompression({
                verbose: true,
                disable: false,
                threshold: 10240,
                algorithm: "gzip",
                ext: ".gz",
            }),
            viteCompression({
                verbose: true,
                disable: false,
                threshold: 10240,
                algorithm: "brotliCompress",
                ext: ".br",
            }),
        ],
    },
    transformHead({ assets }) {
        const myFontFile = assets.find(file => /jinkai\.\w+\.ttf/.test(file))
        if (myFontFile) {
            return [
                [
                    'link',
                    {
                        rel: 'preload',
                        href: myFontFile,
                        as: 'font',
                        type: 'font/ttf',
                        crossorigin: ''
                    }
                ]
            ]
        }
    },
    themeConfig: {
        nav: [
            { text: '神奇小故事', link: 'https://ruozhi.pages.dev/' },
        ],
        editLink: {
            "text": "编辑此页",
            pattern: 'https://github.com/Liao-Ke/everyday/edit/master/story/:path'
        },
        search: {
            provider: 'algolia',
            options: {
                appId: process.env.ALGOLIA_APP_ID || '',
                apiKey: process.env.ALGOLIA_API_KEY || '',
                indexName: process.env.ALGOLIA_INDEX_NAME || '',
                locales: {
                    zh: {
                        placeholder: '搜索故事',
                        translations: {
                            button: {
                                buttonText: '搜索故事',
                                buttonAriaLabel: '搜索故事'
                            },
                            modal: {
                                searchBox: {
                                    resetButtonTitle: '清除查询条件',
                                    resetButtonAriaLabel: '清除查询条件',
                                    cancelButtonText: '取消',
                                    cancelButtonAriaLabel: '取消'
                                },
                                startScreen: {
                                    recentSearchesTitle: '搜索历史',
                                    noRecentSearchesText: '没有搜索历史',
                                    saveRecentSearchButtonTitle: '保存至搜索历史',
                                    removeRecentSearchButtonTitle: '从搜索历史中移除',
                                    favoriteSearchesTitle: '收藏',
                                    removeFavoriteSearchButtonTitle: '从收藏中移除'
                                },
                                errorScreen: {
                                    titleText: '无法获取结果',
                                    helpText: '你可能需要检查你的网络连接'
                                },
                                footer: {
                                    selectText: '选择',
                                    navigateText: '切换',
                                    closeText: '关闭',
                                    searchByText: '搜索提供者'
                                },
                                noResultsScreen: {
                                    noResultsText: '无法找到相关结果',
                                    suggestedQueryText: '你可以尝试查询',
                                    reportMissingResultsText: '你认为该查询应该有结果？',
                                    reportMissingResultsLinkText: '点击反馈'
                                }
                            }
                        }
                    }
                }
            }
        },
        outline: {
            label: '大纲',
            level: 'deep'
        },
        docFooter: {
            prev: '上一页',
            next: '下一页'
        },
        lastUpdated: {
            text: '最后更新时间'
        },
        darkModeSwitchLabel: '切换主题',
        lightModeSwitchTitle: '浅色模式',
        darkModeSwitchTitle: '深色模式',
        sidebarMenuLabel: '目录',
        returnToTopLabel: '返回顶部',

        sidebar: sidebar,

        socialLinks: [
            { icon: 'github', link: 'https://github.com/Liao-Ke/everyday' }
        ]
    },
    markdown: {
        math: false,
        container: {
            tipLabel: '提示',
            warningLabel: '警告',
            dangerLabel: '危险',
            infoLabel: '信息',
            detailsLabel: '详细信息'
        }
    },
})
