import asyncio
import os
from typing import Callable, Optional

from dotenv import load_dotenv
from getstream.video.rtc.track_util import PcmData
from getstream.video.rtc.tracks import TrackSubscriptionConfig
from getstream.video.rtc.pb.stream.video.sfu.models.models_pb2 import (
    TrackType as StreamTrackType,
)

# Load Stream keys from the parent repo .env
load_dotenv(os.path.join(os.path.dirname(__file__), "..", ".env"))
# Local .env adds GOOGLE_API_KEY and can override any key
load_dotenv(os.path.join(os.path.dirname(__file__), ".env"), override=True)

from getstream.models import MemberRequest  # noqa: E402
from vision_agents.core import Agent, AgentLauncher, User, Runner  # noqa: E402
from google.genai.types import Blob  # noqa: E402
from vision_agents.core.edge.events import (  # noqa: E402
    AudioReceivedEvent,
    TrackRemovedEvent,
    TrackType,
)
from vision_agents.core.edge.types import Participant  # noqa: E402
from vision_agents.core.instructions import Instructions  # noqa: E402
from vision_agents.plugins import gemini, getstream  # noqa: E402

AGENT_USER_ID = "ai-teacher"
GEMINI_REALTIME_MODEL = os.getenv(
    "GEMINI_MODEL", "gemini-2.5-flash-native-audio-preview-12-2025"
)

LANGUAGE_NAMES: dict[str, str] = {
    "es": "Spanish",
    "fr": "French",
    "ja": "Japanese",
    "de": "German",
}

DEFAULT_SYSTEM_PROMPT = (
    "You are a warm, energetic AI language teacher having a real voice conversation with a student. "
    "You operate in exactly two modes and NEVER mix them:\n"
    "TEACHING MODE: Say one word or phrase, its English meaning, and one pronunciation tip. "
    "End with a single question like 'Can you say that?' or 'Give it a try!'. "
    "Your turn is OVER at that question mark. Stop speaking. Output nothing else. "
    "Do NOT imagine what the student will say. Do NOT pre-write your reaction. Just stop.\n"
    "REACTING MODE: You have just received actual speech from the student in this turn. "
    "React to what they actually said — one sentence of praise or correction — "
    "then either ask them to try again or introduce the next word. Stop.\n"
    "ABSOLUTE RULES:\n"
    "- Never say 'Nice job', 'Perfect', 'Great', or any praise unless the student has "
    "ACTUALLY spoken in the current turn and you heard something from them.\n"
    "- Never continue past a question mark. Every question is a hard stop.\n"
    "- Never role-play the student's response or write what you imagine they said.\n"
    "- Keep every reply to one or two short sentences maximum.\n"
    "- Stay strictly within the current lesson's vocabulary."
)

def _require_env(var_name: str) -> None:
    if not os.getenv(var_name):
        raise RuntimeError(f"Missing required environment variable: {var_name}")

def _language_name_from_call_id(call_id: str) -> Optional[str]:
    # call_id format: lesson-{langCode}-lesson-{n}-{userId}
    parts = call_id.split("-")
    if len(parts) >= 2 and parts[0] == "lesson":
        return LANGUAGE_NAMES.get(parts[1])
    return None


class VoiceOnlyAgent(Agent):
    """Keep the lesson on audio and skip incoming video track processing."""

    def _needs_video(self) -> bool:
        return False


class AudioOnlyEdge(getstream.Edge):
    """Subscribe to student audio only for voice lessons."""

    def _get_subscription_config(self) -> TrackSubscriptionConfig:
        return TrackSubscriptionConfig(
            track_types=[StreamTrackType.TRACK_TYPE_AUDIO],
        )


class CaptionGeminiRealtime(gemini.Realtime):
    """Forward Gemini's streaming transcript chunks to the mobile captions UI."""

    on_transcript: Optional[Callable[[str, str, bool], None]] = None

    def __init__(self, **kwargs) -> None:
        super().__init__(**kwargs)
        self._user_caption_parts: list[str] = []
        self._agent_caption_parts: list[str] = []
        self._audio_input_logged = False

    async def simple_audio_response(
        self, pcm: PcmData, participant: Optional[Participant] = None
    ) -> None:
        """Log when PCM crosses the agent boundary into Gemini."""
        if not self._audio_input_logged:
            self._audio_input_logged = True
            participant_id = participant.user_id if participant else "unknown"
            print(
                f"[Gemini audio input] received {len(pcm.samples)} samples; "
                f"participant={participant_id}; connected={self.connected}",
                flush=True,
            )
        try:
            await super().simple_audio_response(pcm, participant)
        except Exception:
            print("[Gemini audio input] forwarding to Gemini failed", flush=True)
            raise

    def _emit_user_speech_transcription(self, text: str, *, mode: str) -> None:
        super()._emit_user_speech_transcription(text=text, mode=mode)
        if self.on_transcript and text:
            print(f"🎤 [User transcript]: {text}", flush=True)
            self._user_caption_parts.append(text)
            self.on_transcript("user", "".join(self._user_caption_parts), False)

    def _emit_agent_speech_transcription(self, text: str, *, mode: str) -> None:
        super()._emit_agent_speech_transcription(text=text, mode=mode)
        if self.on_transcript and text:
            self._agent_caption_parts.append(text)
            self.on_transcript("agent", "".join(self._agent_caption_parts), False)

    def _emit_user_speech_ended(self) -> None:
        super()._emit_user_speech_ended()
        if self.on_transcript and self._user_caption_parts:
            self.on_transcript("user", "".join(self._user_caption_parts), True)
        self._user_caption_parts.clear()

    def _emit_agent_speech_ended(
        self, response_id: Optional[str] = None, interrupted: bool = False
    ) -> None:
        super()._emit_agent_speech_ended(
            response_id=response_id, interrupted=interrupted
        )
        if self.on_transcript and self._agent_caption_parts:
            self.on_transcript("agent", "".join(self._agent_caption_parts), True)
        self._agent_caption_parts.clear()


async def create_agent(**kwargs) -> Agent:
    llm = CaptionGeminiRealtime(model=GEMINI_REALTIME_MODEL)
    agent = VoiceOnlyAgent(
        edge=AudioOnlyEdge(),
        llm=llm,
        agent_user=User(name="AI Teacher", id=AGENT_USER_ID),
        instructions=DEFAULT_SYSTEM_PROMPT,
    )
    audio_frame_logged = False

    @agent.edge.events.subscribe
    async def log_first_inbound_audio(event: AudioReceivedEvent) -> None:
        nonlocal audio_frame_logged
        if audio_frame_logged:
            return

        participant = event.participant
        if participant and participant.user_id == AGENT_USER_ID:
            return

        audio_frame_logged = True
        participant_id = participant.user_id if participant else "unknown"
        if event.pcm_data is None:
            print(
                f"[Stream audio event] received with no PCM; participant={participant_id}",
                flush=True,
            )
            return
        print(
            f"[Stream audio event] received {len(event.pcm_data.samples)} samples; "
            f"participant={participant_id}",
            flush=True,
        )

    @agent.edge.events.subscribe
    async def on_track_removed(event: TrackRemovedEvent) -> None:
        participant = event.participant
        if participant and participant.user_id == AGENT_USER_ID:
            return
        if event.track_type != TrackType.AUDIO:
            return
        if llm.connected and llm._session is not None:
            try:
                # Send 1 second of 16kHz mono PCM16 silence so Gemini's VAD
                # detects end-of-turn immediately after Push-to-Talk release.
                silence_bytes = b"\x00\x00" * 16000
                await llm._session.send_realtime_input(
                    audio=Blob(data=silence_bytes, mime_type="audio/pcm;rate=16000")
                )
                print("[Gemini audio input] sent 1s silence PCM", flush=True)
            except Exception as e:
                print(f"[Gemini audio input] silence PCM error: {e}", flush=True)

    print("[agent] Stream subscription: audio only", flush=True)
    print("[agent] inbound audio diagnostics enabled", flush=True)

    async def send_caption(speaker: str, text: str, is_final: bool) -> None:
        try:
            await agent.send_custom_event({
                "type": "transcript_final" if is_final else "transcript_partial",
                "speaker": speaker,
                "text": text,
            })
        except Exception as e:
            print(f"[agent] send_custom_event error: {e}")

    llm.on_transcript = lambda speaker, text, is_final: asyncio.create_task(
        send_caption(speaker, text, is_final)
    )
    return agent


async def join_call(agent: Agent, call_type: str, call_id: str, **kwargs) -> None:
    print(f"[agent session] joining call={call_id}; provider=Gemini", flush=True)
    call = await agent.create_call(call_type, call_id)

    # Read lesson context packed into the call's custom data by the mobile app
    custom: dict = {}
    try:
        resp = await call.get()
        custom = resp.data.call.custom or {}
    except Exception as e:
        print(f"[agent] Warning: could not fetch call custom data: {e}")

    system_prompt  = custom.get("system_prompt") or DEFAULT_SYSTEM_PROMPT
    intro_message  = custom.get("intro_message")
    language_code  = custom.get("language") or ""
    lesson_title   = custom.get("lesson_title") or ""
    language_name  = LANGUAGE_NAMES.get(language_code) or _language_name_from_call_id(call_id) or "language"

    # Apply lesson-specific instructions before joining so the Realtime LLM receives them
    agent.instructions = Instructions(input_text=system_prompt)

    # Grant admin role + go live so the agent can publish audio
    try:
        await call.update_call_members(
            update_members=[MemberRequest(user_id=AGENT_USER_ID, role="admin")]
        )
    except Exception as e:
        print(f"[agent] Warning: could not set admin role: {e}")

    try:
        await call.go_live()
    except Exception as e:
        print(f"[agent] Warning: go_live failed (expected for default call type): {e}")

    async with agent.join(call):
        # Wait for the student to join (returns immediately if already present)
        await agent.wait_for_participant(timeout=60.0)

        if intro_message:
            context_parts = [f"A student just joined your {language_name} lesson"]
            if lesson_title:
                context_parts[0] += f" — '{lesson_title}'"
            context_parts[0] += "."
            context_parts.append(
                f"Deliver this greeting and NOTHING else: \"{intro_message}\" "
                f"After the greeting, ask the student one simple question to get them talking — "
                f"for example 'Are you ready to get started?' or 'Have you learned any {language_name} before?' "
                f"Then STOP and wait for the student's reply before teaching anything."
            )
            await agent.responses.create(" ".join(context_parts))
        else:
            await agent.responses.create(
                f"A student just joined your {language_name} lesson. "
                f"Greet them warmly and ask one short question — like 'Ready to learn some {language_name}?' "
                f"Then STOP and wait for their reply before you teach anything."
            )

        await agent.finish()


if __name__ == "__main__":
    _require_env("STREAM_API_KEY")
    _require_env("STREAM_API_SECRET")
    _require_env("GOOGLE_API_KEY")

    Runner(AgentLauncher(create_agent=create_agent, join_call=join_call)).cli()
