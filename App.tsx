import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Modal, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as Haptics from 'expo-haptics';
import { useVideoPlayer, VideoView } from 'expo-video';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { C, F } from './src/theme';
import { totals, useActivity } from './src/api/activity';
import { brandLogo, findBuyable, findPinkPicks, Product, scrapeProduct, verifyProduct, watchPrice } from './src/api/context';
import { analyzeRoom, identifyItem, RoomInfo } from './src/api/llm';
import { renderRoom, startReveal, uploadImage, waitForVideo } from './src/api/runware';
import { deleteIssue, Issue, loadIssues, saveIssue } from './src/archive';

const VIBES = ['soft blush', 'dreamhouse', 'pink minimal', 'cozy rose', 'Y2K glam'];
const DEFAULT_INFO: RoomInfo = { room_type: 'room', style: 'undecided', summary: 'A room waiting for its pink era.', ideas: ['accent chair', 'area rug', 'floor lamp', 'wall art'] };

type Screen = 'home' | 'build' | 'render' | 'result';

const tap = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
const win = () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
const money = (n?: number) => (n == null ? '—' : `$${n.toLocaleString('en-US', { maximumFractionDigits: n % 1 ? 2 : 0, minimumFractionDigits: n % 1 ? 2 : 0 })}`);

async function pickPhoto(camera: boolean) {
  const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    Alert.alert('Permission needed', 'Please allow access to continue.');
    return null;
  }
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.9 };
  const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (res.canceled || !res.assets?.[0]) return null;
  const small = await manipulateAsync(res.assets[0].uri, [{ resize: { width: 1280 } }], { compress: 0.75, format: SaveFormat.JPEG, base64: true });
  return { uri: small.uri, base64: small.base64! };
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
    </SafeAreaProvider>
  );
}

function Main() {
  const insets = useSafeAreaInsets();
  const [screen, setScreen] = useState<Screen>('home');
  const [roomLocal, setRoomLocal] = useState<string>();
  const [roomUrl, setRoomUrl] = useState<string>();
  const [roomB64, setRoomB64] = useState<string>();
  const [uploadErr, setUploadErr] = useState(false);
  const [info, setInfo] = useState<RoomInfo>();
  const [items, setItems] = useState<Product[]>([]);
  const [vibe, setVibe] = useState(VIBES[0]);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [renderUrl, setRenderUrl] = useState<string>();
  const [showBefore, setShowBefore] = useState(false);
  const [videoUrl, setVideoUrl] = useState<string>();
  const [videoState, setVideoState] = useState<string | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState('');
  const [apisOpen, setApisOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [recipeOpen, setRecipeOpen] = useState(true);
  const [issues, setIssues] = useState<Issue[]>([]);
  const issueRef = useRef<Issue | null>(null);

  useEffect(() => {
    loadIssues().then(setIssues);
  }, []);

  function openIssue(i: Issue) {
    tap();
    issueRef.current = i;
    setRoomUrl(i.roomUrl);
    setRoomLocal(i.roomUrl);
    setRenderUrl(i.renderUrl);
    setVideoUrl(i.videoUrl);
    setVideoState(null);
    setItems(i.items);
    setVibe(i.vibe);
    setNotes(i.notes || '');
    setInfo(undefined);
    setScreen('result');
  }
  const activity = useActivity();
  const t = totals(activity);
  const roomInfoPromise = useRef<Promise<RoomInfo> | null>(null);

  const patch = (id: string, p: Partial<Product>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...p } : x)));

  useEffect(() => {
    items.forEach((it) => {
      if (it.store && !it.logo) brandLogo(it.store).then((logo) => logo && patch(it.id, { logo }));
    });
  }, [items.map((i) => i.store).join('|')]);

  async function startRoom(camera: boolean) {
    tap();
    const ph = await pickPhoto(camera);
    if (!ph) return;
    setRoomLocal(ph.uri);
    setRoomB64(ph.base64);
    setItems([]);
    setRenderUrl(undefined);
    setVideoUrl(undefined);
    setVideoState(null);
    issueRef.current = null;
    setRoomUrl(undefined);
    setInfo(undefined);
    setScreen('build');
    await uploadRoom(ph.base64);
  }

  async function uploadRoom(b64 = roomB64) {
    if (!b64) return;
    setUploadErr(false);
    setBusy('uploading the room');
    try {
      const url = await uploadImage(b64);
      setRoomUrl(url);
      setBusy(null);
      roomInfoPromise.current = analyzeRoom(url).catch(() => DEFAULT_INFO);
      roomInfoPromise.current.then(setInfo);
    } catch (e: any) {
      setUploadErr(true);
      setBusy(null);
    }
  }

  async function addItemPhoto(camera: boolean) {
    tap();
    const ph = await pickPhoto(camera);
    if (!ph) return;
    const id = Math.random().toString(36).slice(2);
    setItems((xs) => [...xs, { id, name: 'Identifying…', source: 'photo', localUri: ph.uri }]);
    try {
      const url = await uploadImage(ph.base64);
      patch(id, { image: url });
      const it = await identifyItem(url).catch(() => null);
      if (!it) {
        patch(id, { name: 'Your piece' });
        return;
      }
      patch(id, { name: it.name, category: it.category });
      const match = await findBuyable(it.search_query);
      if (match) patch(id, { price: match.price, url: match.url, store: match.store, name: it.name });
    } catch {
      patch(id, { name: 'Your piece' });
    }
  }

  async function addLink() {
    const url = link.trim();
    setLinkOpen(false);
    setLink('');
    if (!/^https?:\/\//.test(url)) return;
    tap();
    const id = Math.random().toString(36).slice(2);
    setItems((xs) => [...xs, { id, name: 'Reading the product page…', source: 'link', url }]);
    try {
      const p = await scrapeProduct(url);
      patch(id, { ...p, id, source: 'link' });
    } catch {
      patch(id, { name: 'Could not read that page' });
    }
  }

  async function pinkPicks() {
    tap();
    setBusy('shopping real stores for pink pieces');
    try {
      const ri = info || (roomInfoPromise.current ? await roomInfoPromise.current : DEFAULT_INFO);
      const picks = (await findPinkPicks(`${ri.room_type}: ${ri.summary}`, ri.ideas, vibe, 6, notes)).map((p) => ({ ...p, loading: true }));
      setItems((xs) => [...xs, ...picks]);
      setBusy('checking live prices and photos');
      const verified = await Promise.all(
        picks.map((p) => Promise.race([verifyProduct(p), new Promise<Product>((r) => setTimeout(() => r(p), 12000))])),
      );
      // keep the first 4 that have a real product photo; drop the rest
      const keep = new Set(verified.filter((v) => v.image).slice(0, 4).map((v) => v.id));
      const byId = Object.fromEntries(verified.map((v) => [v.id, v]));
      setItems((xs) =>
        xs.filter((x) => !(x.id in byId) || keep.has(x.id)).map((x) => (keep.has(x.id) ? { ...x, ...byId[x.id], loading: false } : x)),
      );
      win();
    } catch (e: any) {
      Alert.alert('Pink picks failed', e.message);
    } finally {
      setBusy(null);
    }
  }

  async function blush() {
    if (!roomUrl) return;
    tap();
    setScreen('render');
    setVideoUrl(undefined);
    setVideoState(null);
    try {
      if (!items.some((i) => i.image)) await pinkPicks();
      const list = await new Promise<Product[]>((res) => setItems((xs) => (res(xs), xs)));
      const refs = list.filter((i) => i.image).map((i) => ({ image: i.image!, name: i.name }));
      const out = await renderRoom(roomUrl, refs, vibe, notes);
      setRenderUrl(out);
      setScreen('result');
      const saved = list.filter((i) => i.image);
      const issue: Issue = {
        id: Math.random().toString(36).slice(2),
        at: Date.now(),
        roomUrl,
        renderUrl: out,
        vibe,
        notes,
        items: saved.map(({ localUri, loading, ...rest }) => rest),
        total: saved.reduce((s, i) => s + (i.price || 0), 0),
      };
      issueRef.current = issue;
      saveIssue(issue).then(setIssues);
      win();
    } catch (e: any) {
      Alert.alert('Render failed', e.message);
      setScreen('build');
    }
  }

  async function makeVideo() {
    if (!roomUrl || !renderUrl) return;
    tap();
    setVideoState('directing · 0%');
    try {
      const id = await startReveal(roomUrl, renderUrl);
      const url = await waitForVideo(id, (p) => setVideoState(`directing · ${Math.round(p)}%`));
      setVideoUrl(url);
      setVideoState(null);
      if (issueRef.current) {
        issueRef.current = { ...issueRef.current, videoUrl: url };
        saveIssue(issueRef.current).then(setIssues);
      }
      win();
    } catch (e: any) {
      setVideoState(null);
      Alert.alert('Video failed', e.message);
    }
  }

  async function watch(p: Product) {
    tap();
    try {
      await watchPrice(p);
      patch(p.id, { watching: true });
    } catch (e: any) {
      Alert.alert('Could not watch price', e.message);
    }
  }

  async function shareResult() {
    const url = videoUrl || renderUrl;
    if (!url) return;
    tap();
    const isVideo = !!videoUrl;
    const caption = `My room, but pink 💗 ${shopItems.length} real pieces · ${money(total)} · made with Blushroom`;
    setSharing(true);
    try {
      const dest = new File(Paths.cache, `blushroom-${Date.now()}.${isVideo ? 'mp4' : 'jpg'}`);
      const file = await File.downloadFileAsync(url, dest);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, { mimeType: isVideo ? 'video/mp4' : 'image/jpeg', dialogTitle: caption });
      } else {
        await Share.share({ message: `${caption} ${url}` });
      }
    } catch {
      await Share.share({ message: `${caption} ${url}` });
    } finally {
      setSharing(false);
    }
  }

  const shopItems = items.filter((i) => i.image);
  const total = shopItems.reduce((s, i) => s + (i.price || 0), 0);

  return (
    <View style={{ flex: 1, backgroundColor: C.pink }}>
      <StatusBar style="dark" />
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'left', 'right', 'bottom']}>
        {/* Masthead */}
        <View style={s.mast}>
          <Pressable onPress={() => (tap(), setScreen('home'))}>
            <Text style={s.mastTitle}>
              Blush<Text style={{ fontStyle: 'italic' }}>room</Text>
            </Text>
          </Pressable>
          <Pressable onPress={() => setApisOpen(true)} hitSlop={8}>
            <Text style={s.mastMeta}>COLOPHON · {String(activity.length).padStart(3, '0')}</Text>
          </Pressable>
        </View>
        <View style={s.ruleThick} />

        {screen === 'home' && (
          <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 20, paddingBottom: 12 }}>
            <Text style={s.kicker}>NO. 01 — THE PINK ISSUE</Text>
            <Text style={s.display}>
              Your room,{'\n'}
              <Text style={{ fontStyle: 'italic' }}>but pink.</Text>
            </Text>
            <View style={s.rule} />
            {[
              ['01', 'Photograph the room you actually live in.'],
              ['02', 'Add pieces you love: a photo, a link, or let us shop.'],
              ['03', 'See them in your space. Then buy them for real.'],
            ].map(([n, txt]) => (
              <View key={n} style={s.step}>
                <Text style={s.stepN}>{n}</Text>
                <Text style={s.stepT}>{txt}</Text>
              </View>
            ))}
            <View style={{ flex: 1 }} />
            {issues.length > 0 && (
              <View style={{ marginBottom: 14 }}>
                <Text style={s.kicker}>BACK ISSUES · {issues.length}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  {issues.map((i) => (
                    <Pressable
                      key={i.id}
                      onPress={() => openIssue(i)}
                      onLongPress={() =>
                        Alert.alert('Remove this issue?', '', [
                          { text: 'Cancel', style: 'cancel' },
                          { text: 'Remove', style: 'destructive', onPress: () => deleteIssue(i.id).then(setIssues) },
                        ])
                      }
                      style={s.issue}
                    >
                      <Image source={{ uri: i.renderUrl }} style={s.issueImg} contentFit="cover" />
                      <Text style={s.issueMeta} numberOfLines={1}>
                        {i.vibe.toUpperCase()}
                      </Text>
                      <Text style={s.issueMeta}>
                        {money(i.total)}
                        {i.videoUrl ? ' · FILM' : ''}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            )}
            <InkButton label="PHOTOGRAPH YOUR ROOM" onPress={() => startRoom(true)} />
            <Pressable onPress={() => startRoom(false)} style={{ paddingVertical: 16, alignItems: 'center' }}>
              <Text style={s.link}>or use a photo from your library</Text>
            </Pressable>
          </ScrollView>
        )}

        {screen === 'build' && (
          <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 120 + insets.bottom }}>
            <Section n="01" title="The room" />
            {roomLocal && <Image source={{ uri: roomLocal }} style={s.photo} contentFit="cover" />}
            {uploadErr && (
              <Pressable onPress={() => (tap(), uploadRoom())} style={[s.outline, { marginTop: 10, borderColor: C.stamp }]}>
                <Text style={[s.outlineText, { color: C.stamp }]}>CONNECTION DROPPED · TAP TO RETRY UPLOAD</Text>
              </Pressable>
            )}
            <Text style={s.caption}>
              FIG. 1 — {info ? `YOUR ${info.room_type.toUpperCase()}, CURRENTLY “${info.style.toUpperCase()}”` : (busy || (roomUrl ? 'reading the space' : uploadErr ? 'not uploaded yet' : 'uploading')).toUpperCase() + '…'}
            </Text>
            {info && <Text style={s.body}>{info.summary}</Text>}

            <Section n="02" title="The mood" />
            <View style={s.vibes}>
              {VIBES.map((v) => (
                <Pressable key={v} onPress={() => (tap(), setVibe(v))}>
                  <Text style={[s.vibe, vibe === v && s.vibeOn]}>{v}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={s.kicker}>THE BRIEF · OPTIONAL</Text>
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder="e.g. turn it into a reading nook, add fairy lights, keep my desk"
              placeholderTextColor={C.inkSoft}
              multiline
              style={[s.input, { marginTop: 0, minHeight: 64, fontFamily: F.serif, fontSize: 16, textAlignVertical: 'top' }]}
            />

            <Section n="03" title="The pieces" />
            <View style={s.addRow}>
              <AddBox label="+ PHOTO" onPress={() => addItemPhoto(true)} />
              <AddBox label="+ LIBRARY" onPress={() => addItemPhoto(false)} />
              <AddBox label="+ LINK" onPress={() => setLinkOpen(true)} />
            </View>
            <Pressable onPress={pinkPicks} disabled={!!busy || !roomUrl} style={({ pressed }) => [s.outline, (pressed || !!busy || !roomUrl) && { opacity: 0.5 }]}>
              <Text style={s.outlineText}>SHOP PINK PIECES FOR ME →</Text>
            </Pressable>

            {busy && (
              <View style={s.busy}>
                <ActivityIndicator color={C.ink} size="small" />
                <Text style={s.busyText}>{busy}…</Text>
              </View>
            )}

            {items.map((it) => (
              <Tag key={it.id} it={it} onRemove={() => setItems((xs) => xs.filter((x) => x.id !== it.id))} />
            ))}
          </ScrollView>
        )}

        {screen === 'render' && (
          <View style={{ flex: 1, paddingHorizontal: 20 }}>
            <Text style={s.kicker}>IN PRODUCTION</Text>
            <Text style={s.display}>
              Placing {shopItems.length || 'the'}{'\n'}
              <Text style={{ fontStyle: 'italic' }}>pieces…</Text>
            </Text>
            {roomLocal && <Image source={{ uri: roomLocal }} style={[s.photo, { opacity: 0.5, marginTop: 12 }]} contentFit="cover" />}
            <View style={s.rule} />
            <Text style={s.kicker}>WIRE</Text>
            {activity.slice(0, 6).map((e) => (
              <Text key={e.id} style={s.wire} numberOfLines={1}>
                {e.ok ? '●' : '○'} {e.sponsor.toUpperCase()} — {e.label}
              </Text>
            ))}
            <Text style={[s.wire, { opacity: 0.6 }]}>◌ RUNWARE — seedream 5.5 · redesigning your room</Text>
          </View>
        )}

        {screen === 'result' && renderUrl && (
          <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
            <Pressable onPressIn={() => setShowBefore(true)} onPressOut={() => setShowBefore(false)}>
              <Image source={{ uri: showBefore ? roomLocal : renderUrl }} style={s.hero} contentFit="cover" transition={120} />
            </Pressable>
            <View style={{ paddingHorizontal: 20 }}>
              <Text style={s.caption}>{showBefore ? 'BEFORE — LET GO FOR AFTER' : `AFTER — “${vibe.toUpperCase()}” · HOLD FOR BEFORE`}</Text>

              <Pressable onPress={() => (tap(), setRecipeOpen((o) => !o))} style={s.recipeHead}>
                <Text style={s.recipeHeadText}>HOW IT WAS MADE</Text>
                <Text style={s.recipeHeadText}>{recipeOpen ? '▴' : '▾'}</Text>
              </Pressable>
              {recipeOpen && (
                <Recipe roomUri={roomLocal || roomUrl} items={shopItems} vibe={vibe} notes={notes} renderUrl={renderUrl} />
              )}

              <View style={{ marginTop: 14 }}>
                <InkButton label={sharing ? 'PREPARING…' : videoUrl ? 'SHARE MY REVEAL FILM' : 'SHARE MY PINK ROOM'} onPress={shareResult} />
              </View>

              <Section n="04" title="The reveal" />
              {videoUrl ? (
                <RevealVideo url={videoUrl} />
              ) : (
                <Pressable onPress={makeVideo} disabled={!!videoState} style={({ pressed }) => [s.outline, (pressed || !!videoState) && { opacity: 0.6 }]}>
                  <Text style={s.outlineText}>{videoState ? videoState.toUpperCase() : 'DIRECT MY REVEAL FILM →'}</Text>
                </Pressable>
              )}

              <Section n="05" title="The receipt" />
              <Receipt items={shopItems} total={total} onWatch={watch} />

              <View style={[s.addRow, { marginTop: 18 }]}>
                <AddBox label="EDIT" onPress={() => setScreen('build')} />
                <AddBox label="RE-BLUSH" onPress={blush} />
                <AddBox label="SHARE" onPress={shareResult} />
              </View>
            </View>
          </ScrollView>
        )}
      </SafeAreaView>

      {screen === 'build' && (
        <Pressable onPress={blush} disabled={!roomUrl || !!busy} style={({ pressed }) => [s.footerBar, { paddingBottom: 18 + Math.max(insets.bottom, 12) }, (pressed || !roomUrl || !!busy) && { opacity: 0.85 }]}>
          <Text style={s.footerText}>BLUSH IT</Text>
          <Text style={s.footerMeta}>{shopItems.length ? `${shopItems.length} PIECES · ${money(total)}` : 'WE’LL PICK THE PIECES'} →</Text>
        </Pressable>
      )}

      <Modal visible={linkOpen} transparent animationType="fade" onRequestClose={() => setLinkOpen(false)}>
        <View style={s.modalBg}>
          <View style={[s.sheet, { paddingBottom: 36 + insets.bottom }]}>
            <Text style={s.kicker}>ADD A PIECE BY LINK</Text>
            <Text style={s.body}>Paste any product page. We read the name, price and photo live from the store.</Text>
            <TextInput value={link} onChangeText={setLink} placeholder="https://" autoCapitalize="none" autoCorrect={false} style={s.input} placeholderTextColor={C.inkSoft} />
            <InkButton label="ADD TO THE ROOM" onPress={addLink} />
            <Pressable onPress={() => setLinkOpen(false)} style={{ paddingVertical: 14, alignItems: 'center' }}>
              <Text style={s.link}>cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal visible={apisOpen} animationType="slide" onRequestClose={() => setApisOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: C.pink }}>
          <View style={s.mast}>
            <Text style={s.mastTitle}>Colophon</Text>
            <Pressable onPress={() => setApisOpen(false)} hitSlop={8}>
              <Text style={s.mastMeta}>CLOSE ✕</Text>
            </Pressable>
          </View>
          <View style={s.ruleThick} />
          <ScrollView contentContainerStyle={{ padding: 20 }}>
            <Text style={s.body}>This issue was researched live on the open web with Context.dev, rendered by Runware, and reasoned privately through TrustedRouter.</Text>
            <View style={s.statGrid}>
              <Stat k="CONTEXT.DEV CALLS" v={t.ctxCalls} />
              <Stat k="ENDPOINTS USED" v={t.ctxEndpoints} />
              <Stat k="CREDITS USED" v={t.ctxCredits} />
              <Stat k="CREDITS LEFT" v={t.ctxRemaining ?? '—'} />
              <Stat k="RUNWARE SPEND" v={`$${t.runwareCost.toFixed(3)}`} />
              <Stat k="PRIVATE LLM CALLS" v={t.llmCalls} />
            </View>
            <View style={s.rule} />
            {activity.map((e) => (
              <View key={e.id} style={s.logRow}>
                <Text style={s.logTop}>
                  {e.ok ? '' : '✕ '}
                  {e.sponsor.toUpperCase()} · {e.endpoint}
                </Text>
                <Text style={s.logLabel}>{e.label}</Text>
                <Text style={s.logTop}>
                  {(e.ms / 1000).toFixed(1)}s{e.credits != null ? ` · ${e.credits} cr` : ''}
                  {e.cost != null ? ` · $${e.cost.toFixed(3)}` : ''}
                </Text>
              </View>
            ))}
            {!activity.length && <Text style={s.body}>Nothing yet. Photograph a room to begin.</Text>}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

function Section({ n, title }: { n: string; title: string }) {
  return (
    <View style={s.section}>
      <View style={s.rule} />
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
        <Text style={s.sectionN}>{n}</Text>
        <Text style={s.sectionT}>{title}</Text>
      </View>
    </View>
  );
}

function Tag({ it, onRemove }: { it: Product; onRemove?: () => void }) {
  const img = it.localUri || it.image;
  return (
    <View style={s.tag}>
      <View style={s.tagHole} />
      {img ? (
        <Image source={{ uri: img }} style={s.tagImg} contentFit="cover" />
      ) : (
        <View style={[s.tagImg, { alignItems: 'center', justifyContent: 'center' }]}>
          {it.loading || it.source !== 'pick' ? <ActivityIndicator color={C.ink} /> : <Text style={s.tagSource}>NO PHOTO</Text>}
        </View>
      )}
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={s.tagSource}>{it.source === 'pick' ? 'OUR PICK' : it.source === 'link' ? 'YOUR LINK' : 'YOUR PHOTO'}</Text>
        <Text style={s.tagName} numberOfLines={2}>
          {it.name}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 }}>
          {it.logo && <Image source={{ uri: it.logo }} style={{ width: 14, height: 14 }} contentFit="contain" />}
          <Text style={s.tagStore} numberOfLines={1}>
            {it.store ? it.store.toUpperCase() : it.source === 'photo' ? 'FINDING A STORE…' : ''}
          </Text>
        </View>
      </View>
      <View style={{ alignItems: 'flex-end', justifyContent: 'space-between', alignSelf: 'stretch' }}>
        {onRemove ? (
          <Pressable onPress={onRemove} hitSlop={10}>
            <Text style={s.tagX}>✕</Text>
          </Pressable>
        ) : (
          <View />
        )}
        <Text style={s.tagPrice}>{money(it.price)}</Text>
      </View>
    </View>
  );
}

function Recipe({ roomUri, items, vibe, notes, renderUrl }: { roomUri?: string; items: Product[]; vibe: string; notes?: string; renderUrl: string }) {
  return (
    <View style={s.recipe}>
      <Text style={s.recipeStep}>A — THE ROOM, AS IT WAS</Text>
      {roomUri && <Image source={{ uri: roomUri }} style={s.recipeRoom} contentFit="cover" />}

      <Text style={s.recipeStep}>B — THE PIECES · {items.length}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {items.map((it) => (
          <View key={it.id} style={{ width: 92, marginRight: 8 }}>
            <Image source={{ uri: it.image || it.localUri }} style={s.recipePiece} contentFit="cover" />
            <Text style={s.recipeCap} numberOfLines={2}>
              {it.name}
            </Text>
            <Text style={s.recipeCap}>
              {it.source === 'pick' ? 'OUR PICK' : it.source === 'link' ? 'YOUR LINK' : 'YOUR PHOTO'}
            </Text>
          </View>
        ))}
        {!items.length && <Text style={s.recipeCap}>No pieces: pink picks only.</Text>}
      </ScrollView>

      <Text style={s.recipeStep}>C — THE DIRECTION</Text>
      <Text style={s.recipeBrief}>
        Mood: <Text style={{ fontStyle: 'italic' }}>{vibe}</Text>
        {notes?.trim() ? `
Brief: “${notes.trim()}”` : ''}
      </Text>

      <Text style={s.recipeStep}>= THE RESULT</Text>
      <Image source={{ uri: renderUrl }} style={s.recipeRoom} contentFit="cover" />
    </View>
  );
}

function Receipt({ items, total, onWatch }: { items: Product[]; total: number; onWatch: (p: Product) => void }) {
  return (
    <View style={s.receipt}>
      <Text style={s.rcHead}>BLUSHROOM GOODS</Text>
      <Text style={s.rcSub}>{new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase()} · LIVE PRICES</Text>
      <Text style={s.rcDash}>{'- '.repeat(40)}</Text>
      {items.map((it) => (
        <View key={it.id} style={{ marginBottom: 12 }}>
          <View style={{ flexDirection: 'row' }}>
            <Text style={[s.rcLine, { flex: 1 }]} numberOfLines={2}>
              {it.name.toUpperCase()}
            </Text>
            <Text style={s.rcLine}> {money(it.price)}</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 16, marginTop: 4 }}>
            <Text style={s.rcMeta}>{it.store?.toUpperCase() || '—'}</Text>
            {it.url && (
              <Pressable onPress={() => Linking.openURL(it.url!)} hitSlop={6}>
                <Text style={s.rcAction}>BUY ↗</Text>
              </Pressable>
            )}
            {it.url && (
              <Pressable onPress={() => onWatch(it)} disabled={it.watching} hitSlop={6}>
                <Text style={[s.rcAction, it.watching && { color: C.stamp }]}>{it.watching ? '[✓] WATCHING PRICE' : '[ ] WATCH PRICE'}</Text>
              </Pressable>
            )}
          </View>
        </View>
      ))}
      <Text style={s.rcDash}>{'- '.repeat(40)}</Text>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={s.rcTotal}>TOTAL</Text>
        <Text style={s.rcTotal}>{money(total)}</Text>
      </View>
      <Text style={[s.rcSub, { marginTop: 10, textAlign: 'center' }]}>* PRICES READ LIVE FROM EACH STORE *</Text>
    </View>
  );
}

function RevealVideo({ url }: { url: string }) {
  const [muted, setMuted] = useState(false);
  const player = useVideoPlayer(url, (p) => {
    p.loop = true;
    p.muted = false;
    p.volume = 1;
    p.play();
  });
  const toggle = () => {
    tap();
    player.muted = !muted;
    setMuted(!muted);
  };
  return (
    <Pressable onPress={toggle}>
      <VideoView player={player} style={s.photo} contentFit="cover" nativeControls={false} />
      <View style={s.soundTag}>
        <Text style={s.soundText}>{muted ? 'SOUND OFF · TAP' : 'SOUND ON · TAP'}</Text>
      </View>
    </Pressable>
  );
}

function InkButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.ink, pressed && { opacity: 0.85 }]}>
      <Text style={s.inkText}>{label}</Text>
      <Text style={s.inkText}>→</Text>
    </Pressable>
  );
}

function AddBox({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.addBox, pressed && { backgroundColor: C.ink }]}>
      {({ pressed }) => <Text style={[s.addText, pressed && { color: C.pink }]}>{label}</Text>}
    </Pressable>
  );
}

function Stat({ k, v }: { k: string; v: string | number }) {
  return (
    <View style={s.stat}>
      <Text style={s.statV}>{v}</Text>
      <Text style={s.statK}>{k}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  mast: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', paddingHorizontal: 20, paddingTop: 6, paddingBottom: 8 },
  issue: { width: 112, marginRight: 10 },
  soundTag: { position: 'absolute', right: 8, bottom: 8, backgroundColor: C.ink, paddingHorizontal: 8, paddingVertical: 4 },
  soundText: { fontFamily: F.mono, fontSize: 10, color: C.pink, letterSpacing: 1 },
  recipeHead: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1.5, borderBottomWidth: 1.5, borderColor: C.ink, paddingVertical: 12, marginTop: 14 },
  recipeHeadText: { fontFamily: F.mono, fontSize: 12, color: C.ink, letterSpacing: 2, fontWeight: '700' },
  recipe: { paddingTop: 4, paddingBottom: 6 },
  recipeStep: { fontFamily: F.mono, fontSize: 10, color: C.ink, letterSpacing: 1.5, marginTop: 14, marginBottom: 8 },
  recipeRoom: { width: '100%', aspectRatio: 4 / 3, borderWidth: 1, borderColor: C.ink },
  recipePiece: { width: 92, height: 92, borderWidth: 1, borderColor: C.ink, backgroundColor: C.paper },
  recipeCap: { fontFamily: F.mono, fontSize: 9, color: C.inkSoft, marginTop: 4, letterSpacing: 0.5 },
  recipeBrief: { fontFamily: F.serif, fontSize: 18, color: C.ink, lineHeight: 26 },
  issueImg: { width: 112, height: 140, borderWidth: 1, borderColor: C.ink, backgroundColor: C.paper },
  issueMeta: { fontFamily: F.mono, fontSize: 9, color: C.ink, letterSpacing: 1, marginTop: 4 },
  mastTitle: { fontFamily: F.serif, fontSize: 30, color: C.ink, letterSpacing: -0.5 },
  mastMeta: { fontFamily: F.mono, fontSize: 11, color: C.ink, letterSpacing: 1, marginBottom: 6 },
  ruleThick: { height: 3, backgroundColor: C.ink, marginHorizontal: 20 },
  rule: { height: 1, backgroundColor: C.rule, marginVertical: 14 },
  kicker: { fontFamily: F.mono, fontSize: 11, color: C.ink, letterSpacing: 2, marginTop: 18, marginBottom: 6 },
  display: { fontFamily: F.serif, fontSize: 54, lineHeight: 56, color: C.ink, letterSpacing: -1.5 },
  step: { flexDirection: 'row', gap: 14, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.rule },
  stepN: { fontFamily: F.mono, fontSize: 12, color: C.ink, marginTop: 3 },
  stepT: { fontFamily: F.serif, fontSize: 19, color: C.ink, flex: 1, lineHeight: 24 },
  ink: { backgroundColor: C.ink, paddingVertical: 20, paddingHorizontal: 20, flexDirection: 'row', justifyContent: 'space-between' },
  inkText: { fontFamily: F.mono, color: C.pink, fontSize: 15, letterSpacing: 2, fontWeight: '700' },
  link: { fontFamily: F.serif, fontStyle: 'italic', fontSize: 16, color: C.ink, textDecorationLine: 'underline' },
  section: { marginTop: 10, marginBottom: 10 },
  sectionN: { fontFamily: F.mono, fontSize: 12, color: C.ink },
  sectionT: { fontFamily: F.serif, fontSize: 28, color: C.ink, fontStyle: 'italic' },
  photo: { width: '100%', aspectRatio: 4 / 3, borderWidth: 1, borderColor: C.ink },
  hero: { width: '100%', aspectRatio: 3 / 4 },
  caption: { fontFamily: F.mono, fontSize: 10, color: C.ink, letterSpacing: 1, marginTop: 8, lineHeight: 15 },
  body: { fontFamily: F.serif, fontSize: 16, color: C.ink, lineHeight: 23, marginTop: 6 },
  vibes: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  vibe: { fontFamily: F.serif, fontSize: 22, color: C.ink, paddingHorizontal: 6, paddingVertical: 2, fontStyle: 'italic' },
  vibeOn: { backgroundColor: C.ink, color: C.pink },
  addRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  addBox: { flex: 1, borderWidth: 1.5, borderColor: C.ink, paddingVertical: 16, alignItems: 'center' },
  addText: { fontFamily: F.mono, fontSize: 12, color: C.ink, letterSpacing: 1.5, fontWeight: '700' },
  outline: { borderWidth: 1.5, borderColor: C.ink, borderStyle: 'dashed', paddingVertical: 16, alignItems: 'center', marginBottom: 12 },
  outlineText: { fontFamily: F.mono, fontSize: 13, color: C.ink, letterSpacing: 1.5, fontWeight: '700' },
  busy: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 10 },
  busyText: { fontFamily: F.mono, fontSize: 12, color: C.ink, letterSpacing: 1 },
  tag: { flexDirection: 'row', backgroundColor: C.paper, borderWidth: 1, borderColor: C.ink, padding: 10, paddingLeft: 26, marginBottom: 10, alignItems: 'center' },
  tagHole: { position: 'absolute', left: 9, top: '50%', marginTop: -5, width: 10, height: 10, borderRadius: 5, borderWidth: 1, borderColor: C.ink, backgroundColor: C.pink },
  tagImg: { width: 76, height: 76, backgroundColor: C.pink },
  tagSource: { fontFamily: F.mono, fontSize: 9, color: C.inkSoft, letterSpacing: 1.5 },
  tagName: { fontFamily: F.serif, fontSize: 16, color: C.ink, marginTop: 2, lineHeight: 20 },
  tagStore: { fontFamily: F.mono, fontSize: 10, color: C.inkSoft, letterSpacing: 1, flexShrink: 1 },
  tagPrice: { fontFamily: F.mono, fontSize: 16, color: C.ink, fontWeight: '700' },
  tagX: { fontFamily: F.mono, fontSize: 14, color: C.inkSoft },
  footerBar: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: C.ink, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 30, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  footerText: { fontFamily: F.serif, fontSize: 26, color: C.pink, fontStyle: 'italic' },
  footerMeta: { fontFamily: F.mono, fontSize: 11, color: C.pink, letterSpacing: 1.5 },
  wire: { fontFamily: F.mono, fontSize: 11, color: C.ink, marginBottom: 6, letterSpacing: 0.5 },
  receipt: { backgroundColor: C.paper, padding: 18, borderWidth: 1, borderColor: C.ink },
  rcHead: { fontFamily: F.mono, fontSize: 16, fontWeight: '700', color: C.ink, textAlign: 'center', letterSpacing: 3 },
  rcSub: { fontFamily: F.mono, fontSize: 10, color: C.inkSoft, textAlign: 'center', letterSpacing: 1, marginTop: 4 },
  rcDash: { fontFamily: F.mono, fontSize: 11, color: C.ink, marginVertical: 10 },
  rcLine: { fontFamily: F.mono, fontSize: 12, color: C.ink, lineHeight: 17 },
  rcMeta: { fontFamily: F.mono, fontSize: 10, color: C.inkSoft },
  rcAction: { fontFamily: F.mono, fontSize: 10, color: C.ink, fontWeight: '700', textDecorationLine: 'underline' },
  rcTotal: { fontFamily: F.mono, fontSize: 18, fontWeight: '700', color: C.ink, letterSpacing: 2 },
  modalBg: { flex: 1, backgroundColor: 'rgba(27,11,24,0.5)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: C.pink, padding: 20, paddingBottom: 36, borderTopWidth: 3, borderTopColor: C.ink },
  input: { borderWidth: 1.5, borderColor: C.ink, backgroundColor: C.paper, padding: 14, marginVertical: 14, color: C.ink, fontFamily: F.mono },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 16, borderTopWidth: 1, borderLeftWidth: 1, borderColor: C.ink },
  stat: { width: '50%', padding: 12, borderRightWidth: 1, borderBottomWidth: 1, borderColor: C.ink },
  statV: { fontFamily: F.serif, fontSize: 30, color: C.ink },
  statK: { fontFamily: F.mono, fontSize: 9, color: C.inkSoft, letterSpacing: 1.5, marginTop: 2 },
  logRow: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.rule },
  logTop: { fontFamily: F.mono, fontSize: 10, color: C.inkSoft, letterSpacing: 1 },
  logLabel: { fontFamily: F.serif, fontSize: 16, color: C.ink, marginVertical: 2 },
});
